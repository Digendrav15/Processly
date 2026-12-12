import { useAuth } from '../context/AuthContext';
import { getCurrentUser } from '../services/otdStorageService';
import { SYSTEMS_CONFIG } from '../config/systemsConfig';
import { normalizeSystemIds } from '../services/userService';

/**
 * Checks if a user has permission for a specific page and action (view, edit, delete)
 * 
 * @param {Object} user - The user object from session / auth
 * @param {string} pagePath - The URL route path of the page (e.g. '/master-system/vendors')
 * @param {'view' | 'edit' | 'delete'} action - The permission action to check
 * @returns {boolean}
 */
export function hasPagePermission(user, pagePath, action = 'view') {
  if (!user || !pagePath) return false;

  const roleUpper = (user.role || (user.userGroup === 'Admin' ? 'ADMIN' : 'EMPLOYEE')).toUpperCase();
  const isAdmin = roleUpper === 'SUPER_ADMIN' || roleUpper === 'ADMIN' || user.userGroup === 'Admin';

  // System Administrators always have full permission
  if (isAdmin) {
    return true;
  }

  const cleanPath = (pagePath || '').split('?')[0];

  // 1. Module Level Verification: Verify user has access to the module containing this page
  const matchingSystem = SYSTEMS_CONFIG.find((sys) =>
    sys.navItems?.some((item) => {
      const itemClean = item.path.split('?')[0];
      return item.path === pagePath || itemClean === cleanPath || (cleanPath && cleanPath.startsWith(itemClean));
    })
  );

  if (matchingSystem) {
    const rawAllowed = user.allowedModules || user.allowed_systems || [];
    const normalized = normalizeSystemIds(rawAllowed, user.role);
    if (!normalized.includes(matchingSystem.id)) {
      return false; // Parent module is not authorized
    }
  }

  // 2. Granular Page-level Verification:
  const pagesConfig = user.permissions?.pages;
  const hasCustomPages = pagesConfig && typeof pagesConfig === 'object' && Object.keys(pagesConfig).length > 0;

  if (hasCustomPages) {
    let pagePerms = pagesConfig[pagePath];
    if (!pagePerms && cleanPath) {
      pagePerms = pagesConfig[cleanPath];
    }
    if (!pagePerms) {
      const entry = Object.entries(pagesConfig).find(([k]) => k.split('?')[0] === cleanPath);
      if (entry) pagePerms = entry[1];
    }

    // STRICT: If user has custom page permissions configured, any page not explicitly granted is DENIED
    if (!pagePerms || typeof pagePerms !== 'object') {
      return false;
    }

    if (action === 'view') {
      return pagePerms.view === true || pagePerms.view === 'true';
    }
    if (action === 'edit') {
      return Boolean(pagePerms.edit);
    }
    if (action === 'delete') {
      return Boolean(pagePerms.delete);
    }
    return false;
  }

  // 3. Fallbacks when user has NO custom page rules configured:
  // Non-admins NEVER have delete access by default
  if (action === 'delete') {
    return false;
  }

  if (action === 'view') {
    return true;
  }

  if (action === 'edit') {
    return true;
  }

  return false;
}

/**
 * React hook to get permissions for the current user on a given page
 */
export function usePagePermission(pagePath) {
  let authUser = null;
  try {
    const auth = useAuth();
    authUser = auth?.user;
  } catch (e) {
    // If used outside AuthProvider, fallback to storage
  }

  const currentUser = authUser || getCurrentUser();
  const roleUpper = (currentUser?.role || (currentUser?.userGroup === 'Admin' ? 'ADMIN' : 'EMPLOYEE')).toUpperCase();
  const isAdmin = roleUpper === 'SUPER_ADMIN' || roleUpper === 'ADMIN' || currentUser?.userGroup === 'Admin';

  const canView = hasPagePermission(currentUser, pagePath, 'view');
  const canEdit = hasPagePermission(currentUser, pagePath, 'edit');
  const canDelete = hasPagePermission(currentUser, pagePath, 'delete');

  return {
    canView,
    canEdit,
    canDelete,
    isAdmin,
    user: currentUser
  };
}

/**
 * Permission Gate Component: Conditionally renders children if permission is granted
 */
export function PermissionGate({ pagePath, action = 'edit', children, fallback = null }) {
  const currentUser = getCurrentUser();
  const allowed = hasPagePermission(currentUser, pagePath, action);
  return allowed ? children : fallback;
}
