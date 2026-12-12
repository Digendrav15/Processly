import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  normalizeSystemIds,
  normalizeUserRecord,
  registerUserTableColumns,
  runUsersWrite,
} from './userService';

const AUTH_STORAGE_KEY = 'processly_authenticated_user';

async function verifyPassword(userRecord, inputPassword) {
  const stored = userRecord?.password_hash ?? userRecord?.password;
  if (stored === null || stored === undefined || stored === '') {
    return {
      valid: false,
      reason: 'Password is not configured for this account. Please contact your administrator.',
    };
  }

  const storedStr = String(stored);
  const inputStr = String(inputPassword);

  if (storedStr === inputStr) {
    return { valid: true };
  }

  // Support SHA-256 hex hashes if stored in password_hash
  if (/^[a-f0-9]{64}$/i.test(storedStr.trim()) && typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoded = new TextEncoder().encode(inputStr);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      if (hex.toLowerCase() === storedStr.trim().toLowerCase()) {
        return { valid: true };
      }
    } catch {
      // Ignore WebCrypto errors and fall through to mismatch
    }
  }

  if (/^\$2[aby]\$/i.test(storedStr.trim())) {
    return {
      valid: false,
      reason:
        'Bcrypt password hashes in password_hash cannot be verified directly from the browser. Use plain text in password_hash or a Supabase RPC check.',
    };
  }

  return { valid: false, reason: 'Incorrect password. Please verify and try again.' };
}

function persistSessionUser(sessionUser) {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sessionUser));
  localStorage.setItem('otd_current_user', JSON.stringify(sessionUser));
  localStorage.setItem('corporate_system_mock_user', JSON.stringify(sessionUser));
}

export const authService = {
  /**
   * Authenticate user with Email or Employee ID and password from Supabase public.users
   */
  async login(identifier, password) {
    if (!identifier || !password) {
      throw new Error('Please enter both Email/Employee ID and Password.');
    }

    const id = identifier.trim();

    if (!isSupabaseConfigured) {
      throw new Error('Supabase database connection is not configured in .env.');
    }

    // Query by email first, then fallback to employee_id (avoids PostgREST .or() filter escaping issues)
    let { data: users, error } = await supabase
      .from('users')
      .select('*')
      .ilike('email', id)
      .limit(1);

    if (!error && (!users || users.length === 0)) {
      const empLookup = await supabase
        .from('users')
        .select('*')
        .ilike('employee_id', id)
        .limit(1);
      users = empLookup.data;
      error = empLookup.error;
    }

    if (error) {
      console.error('Supabase users query error:', error);
      throw new Error(error.message || 'Database error occurred during login.');
    }

    if (!users || users.length === 0) {
      throw new Error('No account found with this Email or Employee ID.');
    }

    const userRecord = users[0];
    registerUserTableColumns(userRecord);

    const check = await verifyPassword(userRecord, password);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    if (userRecord.is_active === false) {
      throw new Error('Your account has been deactivated. Please contact your system administrator.');
    }

    // Update only login tracking columns that exist on this public.users table
    const loginUpdates = {};
    if ('last_login_at' in userRecord) loginUpdates.last_login_at = new Date().toISOString();
    if ('failed_login_attempts' in userRecord) loginUpdates.failed_login_attempts = 0;
    if ('updated_at' in userRecord) loginUpdates.updated_at = new Date().toISOString();

    if (Object.keys(loginUpdates).length > 0) {
      const { error: updateErr } = await supabase
        .from('users')
        .update(loginUpdates)
        .eq('id', userRecord.id);
      if (updateErr) {
        console.warn('Could not update login timestamp:', updateErr.message);
      }
    }

    const sessionUser = normalizeUserRecord(userRecord);
    persistSessionUser(sessionUser);

    return sessionUser;
  },

  /**
   * Get currently authenticated user from active session
   */
  async getCurrentUser() {
    const stored =
      localStorage.getItem(AUTH_STORAGE_KEY) ||
      localStorage.getItem('otd_current_user') ||
      localStorage.getItem('corporate_system_mock_user');

    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.id) {
          // If Supabase is online, fetch latest profile from DB
          if (isSupabaseConfigured) {
            try {
              const { data: dbUser, error } = await supabase
                .from('users')
                .select('*')
                .eq('id', parsed.id)
                .single();

              if (!error && dbUser) {
                if (dbUser.is_active === false) {
                  await this.logout();
                  return null;
                }
                const refreshed = normalizeUserRecord(dbUser);
                persistSessionUser(refreshed);
                return refreshed;
              }
            } catch (err) {
              // Return parsed local session if offline
            }
          }
          return {
            ...parsed,
            allowedModules: normalizeSystemIds(parsed.allowedModules || parsed.allowed_systems, parsed.role)
          };
        }
      } catch (e) {
        console.warn('Failed to parse user session:', e);
      }
    }

    return null;
  },

  /**
   * Sign out user and clear storage
   */
  async logout() {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem('otd_current_user');
    localStorage.removeItem('corporate_system_mock_user');
    localStorage.removeItem('taskflow_active_system');
  },

  /**
   * Update profile details in Supabase
   */
  async updateProfile(userId, updateData) {
    if (isSupabaseConfigured && userId) {
      const payload = {
        ...updateData,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await runUsersWrite('update', payload, userId);

      if (error) throw error;
      const updated = normalizeUserRecord(data);
      persistSessionUser(updated);
      return updated;
    }

    const current = await this.getCurrentUser();
    const updated = { ...current, ...updateData };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  }
};
