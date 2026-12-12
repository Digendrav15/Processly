import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';
import { notificationService } from '../services/notificationService';
import { normalizeSystemIds } from '../services/userService';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  // Synchronously initialize from cache to prevent blank/loading flash on navigation
  const [user, setUser] = useState(() => {
    try {
      const stored =
        localStorage.getItem('processly_authenticated_user') ||
        localStorage.getItem('otd_current_user') ||
        localStorage.getItem('corporate_system_mock_user');
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => !user);

  useEffect(() => {
    // Background validation without setting loading: true if user is already present
    loadUser(!user);

    const handleSessionUpdate = (e) => {
      // Direct session update event with full user object
      if (e?.type === 'user_session_update') {
        if (e?.detail && typeof e.detail === 'object' && (e.detail.id || e.detail.email)) {
          setUser(e.detail);
          return;
        }
      }

      // OTD storage updates: ONLY care if it is a session key, ignore general data updates
      if (e?.type === 'otd_storage_update') {
        const key = e?.detail?.key;
        const sessionKeys = ['otd_current_user', 'corporate_system_mock_user', 'processly_authenticated_user'];
        if (key && !sessionKeys.includes(key)) {
          return; // Ignore other storage updates (employees, orders, vendors, etc.)
        }
      }

      // Cross-tab storage updates: ignore non-session keys
      if (e?.type === 'storage') {
        const key = e?.key;
        const sessionKeys = ['otd_current_user', 'corporate_system_mock_user', 'processly_authenticated_user'];
        if (key && !sessionKeys.includes(key)) {
          return;
        }
      }

      // Refresh session in background silently (showLoading = false to prevent App unmount)
      loadUser(false);
    };

    window.addEventListener('user_session_update', handleSessionUpdate);
    window.addEventListener('otd_storage_update', handleSessionUpdate);
    window.addEventListener('storage', handleSessionUpdate);

    return () => {
      window.removeEventListener('user_session_update', handleSessionUpdate);
      window.removeEventListener('otd_storage_update', handleSessionUpdate);
      window.removeEventListener('storage', handleSessionUpdate);
    };
  }, []);

  const loadUser = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const currentUser = await authService.getCurrentUser();
      if (currentUser) {
        setUser(currentUser);
      }
    } catch (err) {
      console.error('Auth load error:', err);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const login = async (email, password) => {
    setLoading(true);
    try {
      const loggedUser = await authService.login(email, password);
      setUser(loggedUser);
      Promise.resolve(notificationService.notifyLogin(loggedUser)).catch(() => {});
      return loggedUser;
    } finally {
      setLoading(false);
    }
  };

  const signup = async (userData) => {
    setLoading(true);
    try {
      const newUser = await authService.signup(userData);
      setUser(newUser);
      notificationService.notifyLogin(newUser);
      return newUser;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      if (user) {
        notificationService.notifyLogout(user);
      }
      await authService.logout();
      localStorage.removeItem('otd_current_user');
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const switchRole = async (targetRole) => {
    setLoading(true);
    try {
      const switchedUser = await authService.switchDemoRole(targetRole);
      localStorage.setItem('otd_current_user', JSON.stringify(switchedUser));
      setUser(switchedUser);
      notificationService.notifyLogin(switchedUser);
      window.dispatchEvent(new CustomEvent('user_session_update', { detail: switchedUser }));
      window.dispatchEvent(new CustomEvent('otd_storage_update', { detail: { key: 'otd_current_user' } }));
      return switchedUser;
    } finally {
      setLoading(false);
    }
  };

  const switchUser = (userObj) => {
    if (!userObj) return;
    localStorage.setItem('corporate_system_mock_user', JSON.stringify(userObj));
    localStorage.setItem('otd_current_user', JSON.stringify(userObj));
    setUser(userObj);
    notificationService.notifyLogin(userObj);
    window.dispatchEvent(new CustomEvent('user_session_update', { detail: userObj }));
    window.dispatchEvent(new CustomEvent('otd_storage_update', { detail: { key: 'otd_current_user' } }));
  };

  const updateProfile = async (updateData) => {
    if (!user) return;
    const updated = await authService.updateProfile(user.id, updateData);
    localStorage.setItem('otd_current_user', JSON.stringify(updated));
    setUser(updated);
    window.dispatchEvent(new CustomEvent('user_session_update', { detail: updated }));
    return updated;
  };

  const userRole = (user?.role || (user?.userGroup === 'Admin' ? 'ADMIN' : 'EMPLOYEE')).toUpperCase();
  const isAdmin = userRole === 'SUPER_ADMIN' || userRole === 'ADMIN' || user?.userGroup === 'Admin';
  const isManager = userRole === 'MANAGER' || (user?.userGroup && user.userGroup.toLowerCase().includes('manager'));

  // Normalize allowed systems from Supabase public.users
  const allowedModules = React.useMemo(() => {
    if (isAdmin) {
      return normalizeSystemIds(null, 'SUPER_ADMIN');
    }
    const raw = user?.allowedModules || user?.allowed_systems || ['tasks'];
    return normalizeSystemIds(raw, userRole);
  }, [user, isAdmin, userRole]);

  const value = {
    user,
    role: userRole,
    isAdmin,
    isManager,
    isEmployee: !isAdmin && !isManager,
    allowedModules,
    loading,
    login,
    signup,
    logout,
    switchRole,
    switchUser,
    updateProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
