import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { storageService } from './storageService';
import { STORAGE_KEYS, getData, setData } from './otdStorageService';
import { SYSTEMS_CONFIG } from '../config/systemsConfig';

const LOCAL_USERS_KEY = 'corporate_system_users';
const cachedUserColumns = new Set();

/**
 * Records known columns from a raw public.users row to adapt inserts/updates across schema variants
 */
export function registerUserTableColumns(row) {
  if (!row || typeof row !== 'object') return;
  Object.keys(row).forEach((col) => cachedUserColumns.add(col));
}

function adaptPayloadToKnownColumns(payload) {
  const adapted = { ...payload };
  if (cachedUserColumns.size === 0) return adapted;

  const pwdValue = adapted.password_hash ?? adapted.password;
  if (pwdValue !== undefined) {
    if (cachedUserColumns.has('password_hash')) {
      adapted.password_hash = pwdValue;
      if (!cachedUserColumns.has('password')) delete adapted.password;
    } else if (cachedUserColumns.has('password')) {
      adapted.password = pwdValue;
      delete adapted.password_hash;
    }
  }

  const phoneValue = adapted.phone !== undefined ? adapted.phone : adapted.mobile;
  if (phoneValue !== undefined) {
    if (cachedUserColumns.has('phone')) {
      adapted.phone = phoneValue;
      if (!cachedUserColumns.has('mobile')) delete adapted.mobile;
    } else if (cachedUserColumns.has('mobile')) {
      adapted.mobile = phoneValue;
      delete adapted.phone;
    }
  }

  ['avatar_url', 'last_login_at', 'failed_login_attempts', 'token_version'].forEach((col) => {
    if (col in adapted && !cachedUserColumns.has(col)) {
      delete adapted[col];
    }
  });

  return adapted;
}

function extractMissingColumn(errorMessage = '') {
  const pgrstMatch = errorMessage.match(/Could not find the '([^']+)' column/i);
  if (pgrstMatch) return pgrstMatch[1];
  const pgMatch = errorMessage.match(/column "([^"]+)" of relation "users" does not exist/i);
  if (pgMatch) return pgMatch[1];
  return null;
}

/**
 * Executes an insert or update on public.users while adapting password/password_hash & mobile/phone columns
 */
export async function runUsersWrite(mode, payload, userId = null) {
  if (cachedUserColumns.size === 0) {
    try {
      const { data: sample } = await supabase.from('users').select('*').limit(1);
      if (Array.isArray(sample) && sample[0]) {
        registerUserTableColumns(sample[0]);
      }
    } catch {
      // Fallback retry below handles missing columns if table is empty
    }
  }

  let currentPayload = adaptPayloadToKnownColumns(payload);

  for (let attempt = 0; attempt < 6; attempt++) {
    if (Object.keys(currentPayload).length === 0) {
      return { data: null, error: null };
    }

    const query =
      mode === 'insert'
        ? supabase.from('users').insert(currentPayload).select().single()
        : supabase.from('users').update(currentPayload).eq('id', userId).select().single();

    const { data, error } = await query;
    if (!error) {
      if (data) registerUserTableColumns(data);
      return { data, error: null };
    }

    const missingCol = extractMissingColumn(error.message || '');
    if (!missingCol || !(missingCol in currentPayload)) {
      return { data: null, error };
    }

    const nextPayload = { ...currentPayload };
    const val = nextPayload[missingCol];
    delete nextPayload[missingCol];

    if (missingCol === 'password' && !('password_hash' in nextPayload)) {
      nextPayload.password_hash = val;
    } else if (missingCol === 'password_hash' && !('password' in nextPayload)) {
      nextPayload.password = val;
    } else if (missingCol === 'mobile' && !('phone' in nextPayload)) {
      nextPayload.phone = val;
    } else if (missingCol === 'phone' && !('mobile' in nextPayload)) {
      nextPayload.mobile = val;
    }

    currentPayload = nextPayload;
  }

  return { data: null, error: new Error('Unable to match users table columns.') };
}

/**
 * Normalizes system/module IDs between Supabase DB representation and frontend SYSTEMS_CONFIG ids
 */
export function normalizeSystemIds(rawSystems, role) {
  const roleUpper = (role || '').toUpperCase();
  if (roleUpper === 'SUPER_ADMIN' || roleUpper === 'ADMIN') {
    return SYSTEMS_CONFIG.map((s) => s.id);
  }
  if (!rawSystems) return ['checklist'];
  const list = Array.isArray(rawSystems) ? rawSystems : [rawSystems];
  const mapped = new Set();

  list.forEach((raw) => {
    if (!raw || typeof raw !== 'string') return;
    const sys = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
    if (sys === 'tasks' || sys === 'checklist' || sys === 'delegation') {
      mapped.add('checklist');
    } else if (sys === 'sales' || sys === 'order-to-delivery' || sys === 'otd' || sys === 'orders') {
      mapped.add('sales');
    } else if (sys === 'master-system' || sys === 'masters' || sys === 'master') {
      mapped.add('master-system');
    } else if (sys === 'purchase' || sys === 'purchases' || sys === 'procurement') {
      mapped.add('purchase');
    } else if (sys === 'lead-to-orders' || sys === 'lead-to-order' || sys === 'leads' || sys === 'lto') {
      mapped.add('lead-to-orders');
    } else if (sys === 'hr' || sys === 'human-resources' || sys === 'people') {
      mapped.add('hr');
    } else if (sys === 'petty-expenses' || sys === 'petty' || sys === 'expenses') {
      mapped.add('petty-expenses');
    } else if (sys === 'doc-subscription' || sys === 'docs' || sys === 'documents' || sys === 'subscriptions') {
      mapped.add('doc-subscription');
    } else if (sys === 'whatsapp' || sys === 'wa') {
      mapped.add('whatsapp');
    } else if (sys === 'mis-summary' || sys === 'mis') {
      mapped.add('mis-summary');
    } else if (sys === 'inventory' || sys === 'stock') {
      mapped.add('inventory');
    } else {
      // Direct match if valid ID in SYSTEMS_CONFIG
      if (SYSTEMS_CONFIG.some((s) => s.id === raw || s.id === sys)) {
        mapped.add(sys);
      }
    }
  });

  return Array.from(mapped);
}

/**
 * Converts frontend module IDs to database allowed_systems array
 */
export function toDatabaseAllowedSystems(modules) {
  if (!Array.isArray(modules)) return ['tasks'];
  const dbSystems = new Set();
  modules.forEach((m) => {
    if (m === 'checklist' || m === 'tasks') dbSystems.add('tasks');
    else if (m === 'lead-to-orders' || m === 'lead_to_orders') dbSystems.add('lead_to_orders');
    else if (m === 'petty-expenses' || m === 'petty_expenses') dbSystems.add('petty_expenses');
    else if (m === 'doc-subscription' || m === 'doc_subscription') dbSystems.add('doc_subscription');
    else if (m === 'mis-summary' || m === 'mis_summary') dbSystems.add('mis_summary');
    else if (m === 'master-system' || m === 'master_system') dbSystems.add('master_system');
    else dbSystems.add(m);
  });
  return Array.from(dbSystems);
}

/**
 * Normalizes a raw Supabase public.users row for full frontend compatibility
 */
export function normalizeUserRecord(u) {
  if (!u) return null;
  registerUserTableColumns(u);
  const role = (u.role || 'EMPLOYEE').toUpperCase();
  let userGroup = 'Employee';
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
    userGroup = 'Admin';
  } else if (role === 'MANAGER') {
    userGroup = 'Manager';
  } else if (u.designation) {
    userGroup = u.designation;
  }

  const allowedModules = normalizeSystemIds(u.allowed_systems, role);
  const phoneOrMobile = u.phone || u.mobile || '';

  return {
    id: u.id,
    code: u.employee_id || '',
    employee_id: u.employee_id || '',
    name: u.full_name || '',
    full_name: u.full_name || '',
    email: u.email || '',
    mobile: phoneOrMobile,
    phone: phoneOrMobile,
    avatar_url: u.avatar_url || '',
    department: u.department || 'Operations',
    department_name: u.department || 'Operations',
    department_id: `dept-${(u.department || 'ops').toLowerCase().slice(0, 3)}`,
    designation: u.designation || 'Associate',
    role: role,
    userGroup: userGroup,
    is_active: u.is_active !== false,
    status: u.is_active !== false ? 'Active' : 'Inactive',
    is_verified: u.is_verified !== false,
    self_assign_enabled: u.permissions?.self_assign_enabled !== false,
    allowed_systems: Array.isArray(u.allowed_systems) ? u.allowed_systems : ['tasks'],
    allowedModules: allowedModules,
    permissions: u.permissions || {},
    token_version: u.token_version,
    last_login_at: u.last_login_at,
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

export function getStoredUsers() {
  const stored = localStorage.getItem(LOCAL_USERS_KEY);
  if (!stored) {
    const otdCached = getData(STORAGE_KEYS.EMPLOYEES, []);
    return Array.isArray(otdCached) ? otdCached : [];
  }
  try {
    const list = JSON.parse(stored);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (u) =>
        !u.id?.startsWith('usr-admin-') &&
        !u.id?.startsWith('usr-manager-') &&
        !u.id?.startsWith('usr-emp-')
    );
  } catch (e) {
    return [];
  }
}

export function saveStoredUsers(users) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

export const userService = {
  getStoredUsers,
  saveStoredUsers,

  /**
   * Fetch all users from Supabase public.users (or fallback to local cache)
   */
  async getUsers() {
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('users')
          .select('*')
          .order('full_name', { ascending: true });

        if (!error && Array.isArray(data)) {
          const normalized = data.map(normalizeUserRecord);
          saveStoredUsers(normalized);
          try {
            localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(normalized));
          } catch (e) {
            // ignore storage quota errors
          }
          return normalized;
        } else if (error) {
          console.warn('Supabase users query error:', error);
        }
      } catch (err) {
        console.warn('Failed to fetch users from Supabase:', err);
      }
      saveStoredUsers([]);
      return [];
    }

    const stored = getStoredUsers();
    if (stored && stored.length > 0) {
      return stored;
    }
    return getData(STORAGE_KEYS.EMPLOYEES, []);
  },

  /**
   * Create a new employee/user in Supabase and local cache
   */
  async createUser(userData) {
    let created = null;

    const empId = (userData.employee_id || userData.code || `EMP-${Math.floor(100 + Math.random() * 900)}`).trim();
    const fullName = (userData.full_name || userData.name || '').trim();
    const email = (userData.email || `${empId.toLowerCase()}@processly.com`).trim();
    const mobile = userData.mobile?.trim() || userData.phone?.trim() || null;
    const department = (userData.department_name || userData.department || 'Operations').trim();
    const designation = (userData.designation || 'Associate').trim();
    const password = (userData.password || 'User@123').trim();
    const isActive = userData.is_active !== undefined ? Boolean(userData.is_active) : (userData.status ? userData.status === 'Active' : true);

    let role = 'EMPLOYEE';
    if (userData.role) {
      const r = userData.role.toUpperCase();
      if (['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'EMPLOYEE'].includes(r)) role = r;
    } else if (userData.userGroup === 'Admin') {
      role = 'ADMIN';
    } else if (userData.userGroup === 'Manager') {
      role = 'MANAGER';
    }

    const rawModules = userData.allowedModules || userData.allowed_systems || ['tasks'];
    const dbSystems = toDatabaseAllowedSystems(rawModules);

    if (isSupabaseConfigured) {
      try {
        const insertPayload = {
          employee_id: empId,
          full_name: fullName,
          email: email,
          mobile: mobile,
          department: department,
          designation: designation,
          password: password,
          role: role,
          avatar_url: userData.avatar_url || null,
          is_active: isActive,
          is_verified: true,
          allowed_systems: dbSystems,
          permissions: userData.permissions || {
            self_assign_enabled: userData.self_assign_enabled !== undefined ? userData.self_assign_enabled : true,
          },
        };

        const { data, error } = await runUsersWrite('insert', insertPayload);

        if (error) {
          console.error('Supabase createUser error:', error);
          throw new Error(error.message || 'Failed to insert user into database');
        } else if (data) {
          created = normalizeUserRecord(data);
        }
      } catch (e) {
        console.error('Failed to create user in Supabase:', e);
        throw e;
      }
    }

    if (!created) {
      created = {
        id: `usr-${Date.now()}`,
        employee_id: empId,
        code: empId,
        full_name: fullName,
        name: fullName,
        email: email,
        mobile: mobile || '',
        phone: mobile || '',
        role: role,
        userGroup: userData.userGroup || 'Associate',
        department_id: `dept-${department.toLowerCase().slice(0, 3)}`,
        department: department,
        department_name: department,
        designation: designation,
        self_assign_enabled: userData.self_assign_enabled !== undefined ? userData.self_assign_enabled : true,
        is_active: isActive,
        status: isActive ? 'Active' : 'Inactive',
        allowed_systems: dbSystems,
        allowedModules: normalizeSystemIds(dbSystems, role),
        permissions: userData.permissions || {},
        avatar_url: userData.avatar_url || '',
        created_at: new Date().toISOString(),
      };
    }

    const users = getStoredUsers();
    users.unshift(created);
    saveStoredUsers(users);

    const otdEmployees = getData(STORAGE_KEYS.EMPLOYEES, []);
    const exists = otdEmployees.some((e) => e.id === created.id || e.code === created.code);
    if (!exists) {
      setData(STORAGE_KEYS.EMPLOYEES, [created, ...otdEmployees]);
    }

    return created;
  },

  /**
   * Update user details in Supabase public.users and local cache
   */
  async updateUser(userId, updateData) {
    let updatedRecord = null;

    if (isSupabaseConfigured && userId) {
      try {
        const dbUpdates = {};
        if (updateData.full_name !== undefined) dbUpdates.full_name = updateData.full_name.trim();
        if (updateData.name !== undefined && !dbUpdates.full_name) dbUpdates.full_name = updateData.name.trim();
        if (updateData.employee_id !== undefined) dbUpdates.employee_id = updateData.employee_id.trim();
        if (updateData.code !== undefined && !dbUpdates.employee_id) dbUpdates.employee_id = updateData.code.trim();
        if (updateData.email !== undefined) dbUpdates.email = updateData.email.trim();
        if (updateData.mobile !== undefined) dbUpdates.mobile = updateData.mobile?.trim() || null;
        if (updateData.phone !== undefined && dbUpdates.mobile === undefined) dbUpdates.mobile = updateData.phone?.trim() || null;
        if (updateData.department_name !== undefined) dbUpdates.department = updateData.department_name.trim();
        if (updateData.department !== undefined && !dbUpdates.department) dbUpdates.department = updateData.department.trim();
        if (updateData.designation !== undefined) dbUpdates.designation = updateData.designation.trim();
        if (updateData.avatar_url !== undefined) dbUpdates.avatar_url = updateData.avatar_url;
        if (updateData.is_active !== undefined) dbUpdates.is_active = Boolean(updateData.is_active);
        if (updateData.status !== undefined && updateData.is_active === undefined) dbUpdates.is_active = updateData.status === 'Active';
        if (updateData.password !== undefined && updateData.password.trim()) dbUpdates.password = updateData.password.trim();

        if (updateData.role !== undefined) {
          const r = updateData.role.toUpperCase();
          dbUpdates.role = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'EMPLOYEE'].includes(r) ? r : 'EMPLOYEE';
        } else if (updateData.userGroup !== undefined) {
          dbUpdates.role = updateData.userGroup === 'Admin' ? 'ADMIN' : (updateData.userGroup === 'Manager' ? 'MANAGER' : 'EMPLOYEE');
        }

        if (updateData.allowedModules !== undefined || updateData.allowed_systems !== undefined) {
          const raw = updateData.allowedModules || updateData.allowed_systems;
          dbUpdates.allowed_systems = toDatabaseAllowedSystems(raw);
        }

        if (updateData.permissions !== undefined) {
          dbUpdates.permissions = updateData.permissions;
        }

        if (Object.keys(dbUpdates).length > 0) {
          dbUpdates.updated_at = new Date().toISOString();
          const { data, error } = await runUsersWrite('update', dbUpdates, userId);

          if (error) {
            console.error('Supabase updateUser error:', error);
            throw new Error(error.message || 'Failed to update user');
          } else if (data) {
            updatedRecord = data;
          }
        }
      } catch (err) {
        console.error('Failed to update user in Supabase:', err);
        throw err;
      }
    }

    const finalObj = updatedRecord ? normalizeUserRecord(updatedRecord) : { id: userId, ...updateData };

    const users = getStoredUsers();
    const index = users.findIndex((u) => u.id === userId);
    if (index !== -1) {
      users[index] = { ...users[index], ...finalObj };
      saveStoredUsers(users);
    }

    const otdEmployees = getData(STORAGE_KEYS.EMPLOYEES, []);
    const otdIndex = otdEmployees.findIndex((u) => u.id === userId);
    if (otdIndex !== -1) {
      otdEmployees[otdIndex] = { ...otdEmployees[otdIndex], ...finalObj };
      setData(STORAGE_KEYS.EMPLOYEES, otdEmployees);
    }

    return finalObj;
  },

  /**
   * Upload profile image to 'Profile_Images' bucket and save avatar_url for user
   */
  async uploadUserAvatar(userId, file, isCurrentUser = false) {
    return storageService.updateUserAvatar(userId, file, isCurrentUser);
  },

  /**
   * Delete user from Supabase public.users and local caches
   */
  async deleteUser(userId) {
    if (isSupabaseConfigured && userId) {
      try {
        const { error } = await supabase.from('users').delete().eq('id', userId);
        if (error) {
          console.error('Supabase deleteUser error:', error);
          throw new Error(error.message || 'Failed to delete user');
        }
      } catch (e) {
        console.warn('Supabase deleteUser error:', e);
        throw e;
      }
    }
    const users = getStoredUsers();
    const filtered = users.filter((u) => u.id !== userId);
    saveStoredUsers(filtered);

    const otdEmployees = getData(STORAGE_KEYS.EMPLOYEES, []);
    const otdFiltered = otdEmployees.filter((u) => u.id !== userId);
    setData(STORAGE_KEYS.EMPLOYEES, otdFiltered);
  },

  async toggleSelfAssign(userId) {
    const users = getStoredUsers();
    const index = users.findIndex((u) => u.id === userId);
    if (index === -1) throw new Error('User not found');

    const nextVal = !users[index].self_assign_enabled;
    users[index].self_assign_enabled = nextVal;
    saveStoredUsers(users);

    if (isSupabaseConfigured) {
      try {
        await supabase
          .from('users')
          .update({
            permissions: { ...(users[index].permissions || {}), self_assign_enabled: nextVal },
            updated_at: new Date().toISOString(),
          })
          .eq('id', userId);
      } catch (e) {
        console.warn('Failed to update permissions in DB:', e);
      }
    }

    return users[index];
  },

  async toggleUserStatus(userId) {
    const users = getStoredUsers();
    const index = users.findIndex((u) => u.id === userId);
    let nextStatus = false;
    if (index !== -1) {
      nextStatus = !users[index].is_active;
      users[index].is_active = nextStatus;
      users[index].status = nextStatus ? 'Active' : 'Inactive';
      saveStoredUsers(users);
    }

    if (isSupabaseConfigured) {
      try {
        await supabase
          .from('users')
          .update({ is_active: nextStatus, updated_at: new Date().toISOString() })
          .eq('id', userId);
      } catch (e) {
        console.warn('Failed to toggle status in DB:', e);
      }
    }

    const otdEmployees = getData(STORAGE_KEYS.EMPLOYEES, []);
    const otdIndex = otdEmployees.findIndex((u) => u.id === userId);
    if (otdIndex !== -1) {
      otdEmployees[otdIndex].is_active = nextStatus;
      otdEmployees[otdIndex].status = nextStatus ? 'Active' : 'Inactive';
      setData(STORAGE_KEYS.EMPLOYEES, otdEmployees);
    }

    return index !== -1 ? users[index] : null;
  },
};

