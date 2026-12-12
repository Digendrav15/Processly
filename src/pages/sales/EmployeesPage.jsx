import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  Shield,
  Phone,
  Mail,
  UserCheck,
  Lock,
  RefreshCw,
  Search,
  Loader2,
  AlertCircle,
  Key,
  Building,
  CheckSquare,
  Square,
  Eye,
  Settings,
  ChevronRight,
  ShieldCheck,
  Sliders
} from 'lucide-react';
import { STORAGE_KEYS, getData, setData, getCurrentUser, setCurrentUser, logAuditAction } from '../../services/otdStorageService';
import { SYSTEMS_CONFIG } from '../../config/systemsConfig';
import { useAuth } from '../../context/AuthContext';
import { userService, normalizeSystemIds, toDatabaseAllowedSystems } from '../../services/userService';
import { usePagePermission } from '../../utils/permissionUtils';

export function EmployeesPage() {
  const [employees, setEmployees] = useState(() => getData(STORAGE_KEYS.EMPLOYEES, []));
  const [loading, setLoading] = useState(() => {
    const cached = getData(STORAGE_KEYS.EMPLOYEES, []);
    return !Array.isArray(cached) || cached.length === 0;
  });
  const [syncing, setSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Active tab in the Add/Edit User modal: 'general' | 'permissions'
  const [activeModalTab, setActiveModalTab] = useState('general');

  const currentUser = getCurrentUser();
  const { switchUser } = useAuth();
  const { canEdit, canDelete } = usePagePermission('/master-system/users');

  const ALL_MODULE_IDS = SYSTEMS_CONFIG.map((sys) => sys.id);

  const [showModal, setShowModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    email: '',
    mobile: '',
    department: 'Executive Management',
    designation: 'Associate',
    userGroup: 'Sales User',
    role: 'EMPLOYEE',
    password: '',
    allowedModules: ALL_MODULE_IDS,
    status: 'Active',
    permissions: {}
  });

  // Granular page-level permissions: { [pagePath]: { view: boolean, edit: boolean, delete: boolean } }
  const [pagePermissions, setPagePermissions] = useState({});

  // Load all users from Supabase public.users on mount
  const loadEmployees = async (silent = false) => {
    // Only show full loader if table has zero data; otherwise sync smoothly in background
    if (!silent && (!employees || employees.length === 0)) {
      setLoading(true);
    } else {
      setSyncing(true);
    }
    setErrorMsg('');

    try {
      const data = await userService.getUsers();
      if (Array.isArray(data)) {
        setEmployees(data);
      }
    } catch (err) {
      console.error('Failed to load users from database:', err);
      setErrorMsg('Could not sync with Supabase. Showing cached records.');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadEmployees();

    const handleUpdate = (e) => {
      if (!e.detail || e.detail.key === STORAGE_KEYS.EMPLOYEES || e.detail.key === 'ALL') {
        const cached = getData(STORAGE_KEYS.EMPLOYEES, []);
        if (Array.isArray(cached) && cached.length > 0) {
          setEmployees(cached);
        }
      }
    };

    window.addEventListener('otd_storage_update', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('otd_storage_update', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const handleOpenModal = (emp = null) => {
    if (!canEdit) {
      alert('You do not have permission to add or edit users.');
      return;
    }
    setActiveModalTab('general');
    if (emp) {
      setEditingEmp(emp);
      const existingPages = emp.permissions?.pages || {};
      setPagePermissions({ ...existingPages });

      const rawAllowed = emp.allowedModules || emp.allowed_systems;
      const normalizedModules = normalizeSystemIds(rawAllowed, emp.role);

      setForm({
        code: emp.code || emp.employee_id || '',
        name: emp.name || emp.full_name || '',
        email: emp.email || '',
        mobile: emp.mobile || emp.phone || '',
        department: emp.department || 'Operations',
        designation: emp.designation || 'Associate',
        userGroup: emp.userGroup || (emp.role === 'ADMIN' || emp.role === 'SUPER_ADMIN' ? 'Admin' : 'Sales User'),
        role: emp.role || 'EMPLOYEE',
        password: '',
        allowedModules: normalizedModules,
        status: emp.status || (emp.is_active !== false ? 'Active' : 'Inactive'),
        permissions: emp.permissions || {}
      });
    } else {
      setEditingEmp(null);
      const randomCode = `EMP-${Math.floor(100 + Math.random() * 900)}`;

      // By default for a new user, start with empty page permissions (admin explicitly grants view/edit/delete)
      setPagePermissions({});

      setForm({
        code: randomCode,
        name: '',
        email: `${randomCode.toLowerCase()}@processly.com`,
        mobile: '',
        department: 'Operations',
        designation: 'Associate',
        userGroup: 'Sales User',
        role: 'EMPLOYEE',
        password: 'User@123',
        allowedModules: ['master-system'],
        status: 'Active',
        permissions: {}
      });
    }
    setShowModal(true);
  };

  const handleToggleModulePermission = (moduleId) => {
    const current = form.allowedModules || [];
    let updated;
    if (current.includes(moduleId)) {
      updated = current.filter((id) => id !== moduleId);
    } else {
      updated = [...current, moduleId];
    }
    setForm({ ...form, allowedModules: updated });
  };

  const handleSelectAllModules = () => {
    setForm({ ...form, allowedModules: ALL_MODULE_IDS });
  };

  const handleClearAllModules = () => {
    setForm({ ...form, allowedModules: [] });
  };

  // Toggle individual action (view, edit, delete) for a specific page path
  const handleTogglePageAction = (path, action) => {
    setPagePermissions((prev) => {
      const current = prev[path] || { view: false, edit: false, delete: false };
      const nextVal = !current[action];
      const updatedPage = { ...current, [action]: nextVal };

      // If view is turned off, automatically disable edit and delete
      if (action === 'view' && !nextVal) {
        updatedPage.edit = false;
        updatedPage.delete = false;
      }
      // If edit or delete is enabled, automatically enable view
      if ((action === 'edit' || action === 'delete') && nextVal) {
        updatedPage.view = true;
      }

      return {
        ...prev,
        [path]: updatedPage
      };
    });
  };

  // Preset setter for a specific module
  const handleSetModulePreset = (moduleId, preset) => {
    const sys = SYSTEMS_CONFIG.find((s) => s.id === moduleId);
    if (!sys || !sys.navItems) return;

    setPagePermissions((prev) => {
      const next = { ...prev };
      sys.navItems.forEach((nav) => {
        if (preset === 'all') {
          next[nav.path] = { view: true, edit: true, delete: true };
        } else if (preset === 'view_edit') {
          next[nav.path] = { view: true, edit: true, delete: false };
        } else if (preset === 'view_only') {
          next[nav.path] = { view: true, edit: false, delete: false };
        } else if (preset === 'none') {
          next[nav.path] = { view: false, edit: false, delete: false };
        }
      });
      return next;
    });
  };

  // Global preset setter across all permitted modules
  const handleSetGlobalPreset = (preset) => {
    setPagePermissions((prev) => {
      const next = { ...prev };
      SYSTEMS_CONFIG.forEach((sys) => {
        if ((form.allowedModules || []).includes(sys.id)) {
          (sys.navItems || []).forEach((nav) => {
            if (preset === 'all') {
              next[nav.path] = { view: true, edit: true, delete: true };
            } else if (preset === 'view_edit') {
              next[nav.path] = { view: true, edit: true, delete: false };
            } else if (preset === 'view_only') {
              next[nav.path] = { view: true, edit: false, delete: false };
            } else if (preset === 'none') {
              next[nav.path] = { view: false, edit: false, delete: false };
            }
          });
        }
      });
      return next;
    });
  };

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return alert('Employee Name is required');
    if (!form.code.trim()) return alert('User Code / Employee ID is required');
    if (!form.email.trim()) return alert('Email Address is required');

    setSaving(true);
    try {
      // Clean pages: only save explicit view/edit/delete for pages in allowed modules
      const cleanedPages = {};
      SYSTEMS_CONFIG.forEach((sys) => {
        if ((form.allowedModules || []).includes(sys.id)) {
          (sys.navItems || []).forEach((nav) => {
            const p = pagePermissions[nav.path];
            if (p && (p.view || p.edit || p.delete)) {
              cleanedPages[nav.path] = {
                view: Boolean(p.view),
                edit: Boolean(p.edit),
                delete: Boolean(p.delete)
              };
            }
          });
        }
      });

      const finalPermissions = {
        ...(form.permissions || {}),
        self_assign_enabled: form.permissions?.self_assign_enabled !== false,
        pages: cleanedPages
      };

      if (editingEmp) {
        const payload = {
          ...form,
          name: form.name.trim(),
          full_name: form.name.trim(),
          code: form.code.trim(),
          employee_id: form.code.trim(),
          email: form.email.trim(),
          mobile: form.mobile?.trim() || null,
          role: form.userGroup === 'Admin' ? 'ADMIN' : form.userGroup === 'Manager' ? 'MANAGER' : 'EMPLOYEE',
          is_active: form.status === 'Active',
          permissions: finalPermissions
        };

        if (form.password && form.password.trim()) {
          payload.password = form.password.trim();
        }

        const updated = await userService.updateUser(editingEmp.id, payload);
        setEmployees((prev) => prev.map((emp) => (emp.id === editingEmp.id ? { ...emp, ...updated } : emp)));
        logAuditAction('Employee Updated', 'User Master', editingEmp.id, payload);

        if (currentUser?.id === editingEmp?.id) {
          setCurrentUser({ ...currentUser, ...updated });
        }
      } else {
        const payload = {
          ...form,
          name: form.name.trim(),
          full_name: form.name.trim(),
          code: form.code.trim(),
          employee_id: form.code.trim(),
          email: form.email.trim(),
          mobile: form.mobile?.trim() || null,
          password: form.password?.trim() || 'User@123',
          role: form.userGroup === 'Admin' ? 'ADMIN' : form.userGroup === 'Manager' ? 'MANAGER' : 'EMPLOYEE',
          is_active: form.status === 'Active',
          permissions: finalPermissions
        };

        const created = await userService.createUser(payload);
        setEmployees((prev) => [created, ...prev]);
        logAuditAction('Employee Created', 'User Master', created.id, payload);
      }

      setShowModal(false);
    } catch (err) {
      console.error('Error saving user:', err);
      alert(`Error saving user to database: ${err.message || 'Operation failed'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEmployee = async (id) => {
    if (!canDelete) {
      alert('You do not have permission to delete users.');
      return;
    }
    if (!window.confirm('Are you sure you want to delete this User? This will remove the record from Supabase.')) return;
    setActionLoadingId(id);
    try {
      await userService.deleteUser(id);
      setEmployees((prev) => prev.filter((e) => e.id !== id));
      logAuditAction('Employee Deleted', 'User Master', id);
    } catch (err) {
      console.error('Error deleting user:', err);
      alert(`Error deleting user: ${err.message || 'Operation failed'}`);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSetCurrentUser = (emp) => {
    setCurrentUser(emp);
    const normalizedModules = normalizeSystemIds(emp.allowedModules || emp.allowed_systems, emp.role);
    switchUser({
      id: emp.id,
      employee_id: emp.code || emp.employee_id,
      name: emp.name || emp.full_name,
      full_name: emp.name || emp.full_name,
      email: emp.email || `${(emp.code || 'emp').toLowerCase()}@processly.com`,
      role: emp.role || (emp.userGroup === 'Admin' ? 'ADMIN' : emp.userGroup === 'Manager' ? 'MANAGER' : 'EMPLOYEE'),
      userGroup: emp.userGroup,
      department: emp.department,
      department_name: emp.department,
      designation: emp.designation,
      allowedModules: normalizedModules,
      allowed_systems: toDatabaseAllowedSystems(normalizedModules),
      permissions: emp.permissions || {},
      is_active: emp.status === 'Active' || emp.is_active !== false
    });
    logAuditAction('Local User Switched', 'User Session', emp.id, { userName: emp.name });
  };

  // Filtered employees list
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (emp.name && emp.name.toLowerCase().includes(q)) ||
        (emp.full_name && emp.full_name.toLowerCase().includes(q)) ||
        (emp.code && emp.code.toLowerCase().includes(q)) ||
        (emp.employee_id && emp.employee_id.toLowerCase().includes(q)) ||
        (emp.email && emp.email.toLowerCase().includes(q)) ||
        (emp.mobile && emp.mobile.includes(q)) ||
        (emp.department && emp.department.toLowerCase().includes(q)) ||
        (emp.designation && emp.designation.toLowerCase().includes(q));

      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && (emp.status === 'Active' || emp.is_active !== false)) ||
        (statusFilter === 'INACTIVE' && (emp.status === 'Inactive' || emp.is_active === false));

      const roleStr = (emp.role || emp.userGroup || '').toUpperCase();
      const matchesRole =
        roleFilter === 'ALL' ||
        (roleFilter === 'ADMIN' && (roleStr.includes('ADMIN') || emp.userGroup === 'Admin')) ||
        (roleFilter === 'MANAGER' && (roleStr.includes('MANAGER') || emp.userGroup === 'Manager')) ||
        (roleFilter === 'STAFF' && !roleStr.includes('ADMIN') && !roleStr.includes('MANAGER'));

      return matchesSearch && matchesStatus && matchesRole;
    });
  }, [employees, searchQuery, statusFilter, roleFilter]);

  // Statistics
  const totalCount = employees.length;
  const activeCount = employees.filter((e) => e.status === 'Active' || e.is_active !== false).length;
  const deptCount = new Set(employees.map((e) => e.department).filter(Boolean)).size;

  return (
    <div className="space-y-3 pb-8">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-500 to-pink-500 flex items-center justify-center text-white shadow-xs">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 font-extrabold text-[10px] uppercase tracking-wider border border-rose-200 dark:border-rose-800/80">
                Master System
              </span>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                User / Employee Master
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs">
                {totalCount} {totalCount === 1 ? 'User' : 'Users'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Synchronized with Supabase <code className="text-rose-600 dark:text-rose-400 font-mono">public.users</code> • Granular Page-Level Edit/Delete Permissions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => loadEmployees(true)}
            disabled={loading || syncing}
            className="flex items-center justify-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer disabled:opacity-50"
            title="Sync from Supabase Database"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-rose-600' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync DB'}</span>
          </button>

          {canEdit && (
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center justify-center space-x-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add User</span>
            </button>
          )}
        </div>
      </div>

      {/* Error alert if any */}
      {errorMsg && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3 rounded-xl flex items-center justify-between text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => loadEmployees(false)} className="underline font-bold hover:text-amber-950">
            Retry Sync
          </button>
        </div>
      )}

      {/* Active Session Compact Bar */}
      <div className="bg-indigo-950/70 border border-indigo-800/40 px-3.5 py-2.5 rounded-xl text-white flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2.5">
          <div className="w-6 h-6 rounded-lg bg-indigo-600/60 flex items-center justify-center text-indigo-300 font-bold text-[11px]">
            <UserCheck className="w-3.5 h-3.5" />
          </div>
          <span>
            Active Session: <strong className="text-white">{currentUser?.name || currentUser?.full_name || 'Digendra Admin'}</strong> ({currentUser?.designation || 'System Administrator'} • {currentUser?.role || currentUser?.userGroup || 'Admin'})
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-indigo-300">
          <span>Active Users: <strong className="text-emerald-400">{activeCount}</strong>/{totalCount}</span>
          <span className="hidden sm:inline">•</span>
          <span>Departments: <strong className="text-white">{deptCount}</strong></span>
          <span className="hidden sm:inline">•</span>
          <span>Permitted Modules: <strong className="text-white">{currentUser?.allowedModules ? currentUser.allowedModules.length : 'All (Admin)'}</strong></span>
        </div>
      </div>

      {/* Search and Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 text-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, employee code, email, mobile, department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-rose-500 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 text-[11px] font-bold">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:outline-hidden"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 text-[11px] font-bold">Role:</span>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:outline-hidden"
            >
              <option value="ALL">All Roles</option>
              <option value="ADMIN">Admins</option>
              <option value="MANAGER">Managers</option>
              <option value="STAFF">Staff / Users</option>
            </select>
          </div>

          {(searchQuery || statusFilter !== 'ALL' || roleFilter !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setRoleFilter('ALL');
              }}
              className="px-2 py-1 text-[11px] text-rose-600 dark:text-rose-400 hover:underline font-bold"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Table Area with Loading / Empty States */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-16 text-center text-xs text-slate-400 flex flex-col items-center justify-center space-y-3 shadow-xs">
          <Loader2 className="w-7 h-7 animate-spin text-rose-600" />
          <span className="font-bold text-slate-700 dark:text-slate-300 text-sm">
            Fetching users from Supabase database...
          </span>
          <span className="text-slate-400 text-xs">Querying public.users table</span>
        </div>
      ) : filteredEmployees.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-12 text-center text-xs text-slate-400 space-y-3 shadow-xs">
          <Users className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-700" />
          <div className="font-bold text-slate-700 dark:text-slate-300 text-sm">
            {searchQuery || statusFilter !== 'ALL' || roleFilter !== 'ALL'
              ? 'No users match your active search and filter criteria.'
              : 'No users found in database.'}
          </div>
          <p className="text-slate-400 text-xs max-w-md mx-auto">
            {searchQuery
              ? 'Try modifying your search keywords or resetting filters.'
              : 'Click "+ Add User" below to create and store employees in Supabase.'}
          </p>
          <button
            onClick={() => handleOpenModal()}
            className="inline-flex items-center space-x-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add New User</span>
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto max-h-[calc(100vh-250px)] overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100/95 dark:bg-slate-800/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-700 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  <th className="px-3.5 py-2.5 w-24">Actions</th>
                  <th className="px-3.5 py-2.5">Code</th>
                  <th className="px-3.5 py-2.5">Employee / User</th>
                  <th className="px-3.5 py-2.5">Department & Role</th>
                  <th className="px-3.5 py-2.5">User Group</th>
                  <th className="px-3.5 py-2.5">Permitted Modules</th>
                  <th className="px-3.5 py-2.5">Page Permissions</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Session Switch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredEmployees.map((emp) => {
                  const isActiveUser =
                    currentUser?.id === emp.id ||
                    currentUser?.employee_id === (emp.code || emp.employee_id) ||
                    currentUser?.code === (emp.code || emp.employee_id);

                  const empModules = emp.allowedModules || ALL_MODULE_IDS;
                  const isBusy = actionLoadingId === emp.id;

                  // Initials for avatar fallback
                  const initials = (emp.name || emp.full_name || 'U')
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2);

                  const isSuperOrAdmin = emp.role === 'SUPER_ADMIN' || emp.role === 'ADMIN' || emp.userGroup === 'Admin';
                  const isManager = emp.role === 'MANAGER' || emp.userGroup === 'Manager';

                  // Count how many custom page edit/delete permissions are set
                  const pagePerms = emp.permissions?.pages || {};
                  const editPagesCount = Object.values(pagePerms).filter((p) => p?.edit).length;
                  const deletePagesCount = Object.values(pagePerms).filter((p) => p?.delete).length;

                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                        isActiveUser ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                      }`}
                    >
                      {/* Action buttons */}
                      <td className="px-3.5 py-2 font-semibold">
                        <div className="flex items-center space-x-1.5">
                          {canEdit && (
                            <button
                              onClick={() => handleOpenModal(emp)}
                              disabled={isBusy}
                              className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-indigo-600 transition-colors"
                              title="Edit User & Permissions"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => handleDeleteEmployee(emp.id)}
                              disabled={isBusy}
                              className="p-1.5 hover:bg-rose-100 dark:hover:bg-rose-950/50 rounded-lg text-slate-500 hover:text-rose-600 transition-colors disabled:opacity-50"
                              title="Delete User from Database"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {!canEdit && !canDelete && (
                            <span className="text-[10px] text-slate-400 italic">Read-only</span>
                          )}
                        </div>
                      </td>

                      {/* Code */}
                      <td className="px-3.5 py-2 font-mono font-bold text-indigo-600 dark:text-indigo-400 text-[11px] whitespace-nowrap">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800">
                          {emp.code || emp.employee_id}
                        </span>
                      </td>

                      {/* Name, Avatar, Email, Phone */}
                      <td className="px-3.5 py-2 font-bold text-slate-900 dark:text-white text-[12px]">
                        <div className="flex items-center gap-2.5">
                          {emp.avatar_url ? (
                            <img
                              src={emp.avatar_url}
                              alt={emp.name || emp.full_name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-2xs"
                              onError={(e) => {
                                e.target.style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-rose-500 to-indigo-600 text-white font-black text-[11px] flex items-center justify-center shadow-2xs shrink-0">
                              {initials}
                            </div>
                          )}

                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate">{emp.name || emp.full_name}</span>
                              {isActiveUser && (
                                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 whitespace-nowrap">
                                  Current Session
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[10.5px] font-normal text-slate-500 dark:text-slate-400 truncate">
                              {emp.email && (
                                <span className="flex items-center gap-1">
                                  <Mail className="w-2.5 h-2.5 text-slate-400" />
                                  <span className="truncate">{emp.email}</span>
                                </span>
                              )}
                              {emp.mobile && (
                                <span className="flex items-center gap-1">
                                  <Phone className="w-2.5 h-2.5 text-slate-400" />
                                  <span>{emp.mobile}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Department & Designation */}
                      <td className="px-3.5 py-2 text-slate-700 dark:text-slate-300 text-[11px]">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {emp.designation || 'Associate'}
                        </div>
                        <div className="text-[10.5px] text-slate-400 flex items-center gap-1">
                          <Building className="w-2.5 h-2.5" />
                          <span>{emp.department || 'Operations'}</span>
                        </div>
                      </td>

                      {/* Role / User Group */}
                      <td className="px-3.5 py-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                            isSuperOrAdmin
                              ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                              : isManager
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Shield className="w-2.5 h-2.5" />
                          {emp.role || emp.userGroup || 'Associate'}
                        </span>
                      </td>

                      {/* Permitted Modules */}
                      <td className="px-3.5 py-2">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {isSuperOrAdmin ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                              All {SYSTEMS_CONFIG.length} Modules (Full Access)
                            </span>
                          ) : (
                            SYSTEMS_CONFIG.map((sys) => {
                              const hasPerm =
                                empModules.includes(sys.id) ||
                                (sys.id === 'checklist' && empModules.includes('tasks')) ||
                                (sys.id === 'lead-to-orders' && empModules.includes('lead_to_orders')) ||
                                (sys.id === 'petty-expenses' && empModules.includes('petty_expenses')) ||
                                (sys.id === 'doc-subscription' && empModules.includes('doc_subscription')) ||
                                (sys.id === 'mis-summary' && empModules.includes('mis_summary')) ||
                                (sys.id === 'master-system' && (empModules.includes('master-system') || empModules.includes('master_system')));

                              return (
                                <span
                                  key={sys.id}
                                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                    hasPerm
                                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                      : 'bg-slate-100 text-slate-400 line-through opacity-40'
                                  }`}
                                >
                                  {sys.shortName}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </td>

                      {/* Page-level CRUD permissions summary */}
                      <td className="px-3.5 py-2">
                        {isSuperOrAdmin ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <ShieldCheck className="w-3 h-3 text-emerald-600" /> Full Edit & Delete
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold text-[10px] border ${
                                editPagesCount > 0
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : 'bg-slate-100 text-slate-400 border-slate-200'
                              }`}
                              title={`${editPagesCount} pages allowed for Edit`}
                            >
                              Edit: {editPagesCount > 0 ? `${editPagesCount} pgs` : 'None'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold text-[10px] border ${
                                deletePagesCount > 0
                                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                  : 'bg-slate-100 text-slate-400 border-slate-200'
                              }`}
                              title={`${deletePagesCount} pages allowed for Delete`}
                            >
                              Delete: {deletePagesCount > 0 ? `${deletePagesCount} pgs` : 'None'}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            emp.status === 'Active' || emp.is_active !== false
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              emp.status === 'Active' || emp.is_active !== false ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          {emp.status || (emp.is_active !== false ? 'Active' : 'Inactive')}
                        </span>
                      </td>

                      {/* Session Switch */}
                      <td className="px-3.5 py-2 text-right">
                        <button
                          onClick={() => handleSetCurrentUser(emp)}
                          disabled={isActiveUser}
                          className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all ${
                            isActiveUser
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 cursor-default border border-emerald-200 dark:border-emerald-800'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer'
                          }`}
                        >
                          {isActiveUser ? 'Active Session' : 'Switch User'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD / EDIT EMPLOYEE MODAL WITH TABS FOR GENERAL & PAGE PERMISSIONS */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 w-full max-w-3xl shadow-2xl space-y-4 max-h-[94vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                  {editingEmp ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    {editingEmp ? `Edit Permissions: ${form.name || form.code}` : 'Add New Employee / User'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Direct synchronization with Supabase <code className="text-rose-500 font-mono">public.users</code>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            {/* TAB SWITCHER */}
            <div className="flex items-center space-x-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl shrink-0 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveModalTab('general')}
                className={`flex-1 py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  activeModalTab === 'general'
                    ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>1. Profile & Module Access</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveModalTab('permissions')}
                className={`flex-1 py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  activeModalTab === 'permissions'
                    ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Lock className="w-3.5 h-3.5 text-amber-500" />
                <span>2. Page Permissions (Edit / Delete Options)</span>
              </button>
            </div>

            {/* MODAL BODY (SCROLLABLE) */}
            <form onSubmit={handleSaveEmployee} className="space-y-4 text-xs flex-1 overflow-y-auto pr-1 custom-scrollbar">
              {/* TAB 1: GENERAL & MODULE ACCESS */}
              {activeModalTab === 'general' && (
                <div className="space-y-3.5">
                  {/* Code & Department */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Employee Code / ID *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="EMP-001"
                        value={form.code}
                        onChange={(e) => setForm({ ...form, code: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Department
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Operations, Sales, IT"
                        value={form.department}
                        onChange={(e) => setForm({ ...form, department: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  {/* Full Name */}
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rahul Sharma"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500 font-semibold"
                    />
                  </div>

                  {/* Email & Mobile */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="employee@processly.com"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Mobile Number
                      </label>
                      <input
                        type="tel"
                        placeholder="+91 9876543210"
                        value={form.mobile}
                        onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500 font-mono"
                      />
                    </div>
                  </div>

                  {/* Designation & User Role */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Designation
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. System Administrator"
                        value={form.designation}
                        onChange={(e) => setForm({ ...form, designation: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        User Role / Group
                      </label>
                      <select
                        value={form.userGroup}
                        onChange={(e) => setForm({ ...form, userGroup: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden font-semibold"
                      >
                        <option value="Admin">Admin (Full Control)</option>
                        <option value="Manager">Manager</option>
                        <option value="Sales User">Sales User</option>
                        <option value="QC User">QC User</option>
                        <option value="Dispatch User">Dispatch User</option>
                        <option value="Accounts User">Accounts User</option>
                        <option value="Associate">Operations Associate</option>
                      </select>
                    </div>
                  </div>

                  {/* Password & Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                        <Key className="w-3 h-3 text-amber-500" />
                        <span>Password {editingEmp ? '(Optional)' : '*'}</span>
                      </label>
                      <input
                        type="text"
                        placeholder={editingEmp ? 'Leave blank to keep unchanged' : 'User@123'}
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Account Status
                      </label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden font-semibold"
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    </div>
                  </div>

                  {/* MODULE PERMISSION CHECKBOXES */}
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-500" /> Authorized Systems / Modules
                      </label>
                      <div className="flex items-center space-x-2 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={handleSelectAllModules}
                          className="text-rose-600 hover:underline"
                        >
                          Select All
                        </button>
                        <span>|</span>
                        <button
                          type="button"
                          onClick={handleClearAllModules}
                          className="text-slate-400 hover:underline"
                        >
                          Clear All
                        </button>
                      </div>
                    </div>
                    <p className="text-[10.5px] text-slate-400">
                      Select which modules this employee can see in navigation switcher:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                      {SYSTEMS_CONFIG.map((sys) => {
                        const isChecked = (form.allowedModules || []).includes(sys.id);
                        return (
                          <label
                            key={sys.id}
                            className={`flex items-center space-x-2 cursor-pointer p-1.5 rounded-lg border transition-all text-xs ${
                              isChecked
                                ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900 text-slate-900 dark:text-white font-bold'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 opacity-70'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleModulePermission(sys.id)}
                              className="rounded text-rose-600 focus:ring-rose-500"
                            />
                            <span className="truncate">{sys.shortName}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Callout to Tab 2 */}
                  <div className="p-3 bg-indigo-50/60 dark:bg-indigo-950/30 rounded-xl border border-indigo-200 dark:border-indigo-800 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-indigo-950 dark:text-indigo-200 text-xs">
                        Want to configure specific Edit & Delete options for each page?
                      </div>
                      <div className="text-[11px] text-indigo-700 dark:text-indigo-400">
                        Customize whether this user can Edit or Delete data on individual pages.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveModalTab('permissions')}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs shadow-xs transition-all cursor-pointer whitespace-nowrap"
                    >
                      Configure Page Permissions →
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: GRANULAR PAGE PERMISSIONS (EDIT / DELETE) */}
              {activeModalTab === 'permissions' && (
                <div className="space-y-4">
                  {/* Presets Toolbar */}
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-rose-500" /> Apply Quick Preset to All Pages:
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSetGlobalPreset('all')}
                          className="px-2.5 py-1 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 rounded-lg font-bold hover:bg-emerald-200 text-[11px] transition-all"
                        >
                          Full Access (View + Edit + Delete)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetGlobalPreset('view_edit')}
                          className="px-2.5 py-1 bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 rounded-lg font-bold hover:bg-indigo-200 text-[11px] transition-all"
                        >
                          View & Edit (No Delete)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetGlobalPreset('view_only')}
                          className="px-2.5 py-1 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg font-bold hover:bg-slate-300 text-[11px] transition-all"
                        >
                          View Only (Read-Only)
                        </button>
                      </div>
                    </div>
                    <p className="text-[10.5px] text-slate-400">
                      Uncheck <strong>Edit</strong> to prevent this employee from creating or modifying records on that page. Uncheck <strong>Delete</strong> to protect records from deletion.
                    </p>
                  </div>

                  {/* Modules Accordion / List */}
                  <div className="space-y-3.5">
                    {SYSTEMS_CONFIG.filter((sys) => (form.allowedModules || []).includes(sys.id)).map((sys) => {
                      const pages = sys.navItems || [];
                      const ModuleIcon = sys.icon || Users;

                      return (
                        <div
                          key={sys.id}
                          className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-2xs"
                        >
                          {/* Module Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-100/80 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              <ModuleIcon className="w-4 h-4 text-rose-500" />
                              <span className="font-extrabold text-slate-900 dark:text-white text-xs">
                                {sys.name}
                              </span>
                              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                                {pages.length} Pages
                              </span>
                            </div>

                            {/* Module-level quick presets */}
                            <div className="flex items-center gap-1.5 text-[10.5px]">
                              <span className="text-slate-400 font-semibold mr-1">Quick Set:</span>
                              <button
                                type="button"
                                onClick={() => handleSetModulePreset(sys.id, 'all')}
                                className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold hover:bg-emerald-100"
                              >
                                All (V+E+D)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetModulePreset(sys.id, 'view_edit')}
                                className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold hover:bg-indigo-100"
                              >
                                View + Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetModulePreset(sys.id, 'none')}
                                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-white border border-slate-200 dark:border-slate-700 font-bold"
                              >
                                Clear All
                              </button>
                            </div>
                          </div>

                          {/* List of Pages in this module */}
                          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {pages.map((p) => {
                              const perms = pagePermissions[p.path] || { view: false, edit: false, delete: false };
                              const NavIcon = p.icon || FileText;

                              return (
                                <div
                                  key={p.path}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                                >
                                  {/* Page info */}
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-5 h-5 rounded flex items-center justify-center text-slate-400 shrink-0">
                                      <NavIcon className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="truncate">
                                      <div className="font-bold text-slate-900 dark:text-white text-xs truncate">
                                        {p.label}
                                      </div>
                                      <div className="text-[10px] font-mono text-slate-400 truncate">
                                        {p.path}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Toggles for View, Edit, Delete */}
                                  <div className="flex items-center gap-2.5 sm:gap-4 shrink-0 pl-7 sm:pl-0">
                                    {/* View Toggle */}
                                    <label
                                      className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-all cursor-pointer ${
                                        perms.view
                                          ? 'bg-indigo-50/60 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold'
                                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 opacity-60'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={Boolean(perms.view)}
                                        onChange={() => handleTogglePageAction(p.path, 'view')}
                                        className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                                      />
                                      <span className="text-[11px]">View / Access</span>
                                    </label>

                                    {/* Edit Toggle */}
                                    <label
                                      className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-all cursor-pointer ${
                                        perms.edit
                                          ? 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold'
                                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 opacity-60'
                                      }`}
                                      title="Allow user to add and edit records on this page"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={Boolean(perms.edit)}
                                        onChange={() => handleTogglePageAction(p.path, 'edit')}
                                        className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5"
                                      />
                                      <span className="text-[11px]">Edit Option</span>
                                    </label>

                                    {/* Delete Toggle */}
                                    <label
                                      className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-all cursor-pointer ${
                                        perms.delete
                                          ? 'bg-rose-50/60 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold'
                                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 opacity-60'
                                      }`}
                                      title="Allow user to delete records on this page"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={Boolean(perms.delete)}
                                        onChange={() => handleTogglePageAction(p.path, 'delete')}
                                        className="rounded text-rose-600 focus:ring-rose-500 w-3.5 h-3.5"
                                      />
                                      <span className="text-[11px]">Delete Option</span>
                                    </label>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {form.allowedModules.length === 0 && (
                      <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
                        No modules selected. Please enable at least one module on Tab 1 first.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Modal Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0">
                <div className="text-[11px] text-slate-400">
                  {activeModalTab === 'general' ? (
                    <span>Next: Click Tab 2 to configure Edit/Delete rights</span>
                  ) : (
                    <span>All changes are saved to Supabase JSONB permissions</span>
                  )}
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-slate-600 dark:text-slate-400 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex items-center space-x-2 px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving to Supabase...</span>
                      </>
                    ) : (
                      <span>{editingEmp ? 'Save Permissions' : 'Create User'}</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
