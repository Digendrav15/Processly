import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { notificationService } from '../services/notificationService';
import { useAuth } from './AuthContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const NotificationContext = createContext();

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await notificationService.getNotifications();
      setNotifications(list);
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
      setError(err?.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial Fetch on component mount
  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications, user]);

  // Setup Supabase Realtime Subscription
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setRealtimeStatus('offline');
      return;
    }

    const channel = notificationService.subscribeToNotifications(
      // On INSERT
      (newNotif) => {
        if (!newNotif) return;
        setNotifications((prev) => {
          // Avoid duplicate entries
          const exists = prev.some((n) => n.id === newNotif.id);
          if (exists) return prev;
          return [newNotif, ...prev];
        });
      },
      // On UPDATE
      (updatedNotif) => {
        if (!updatedNotif) return;
        setNotifications((prev) =>
          prev.map((n) => (n.id === updatedNotif.id ? updatedNotif : n))
        );
      },
      // On DELETE
      (deletedRecord) => {
        if (!deletedRecord?.id) return;
        setNotifications((prev) => prev.filter((n) => n.id !== deletedRecord.id));
      }
    );

    if (channel) {
      setRealtimeStatus('connected');
    }

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  const markAsRead = async (id) => {
    await notificationService.markAsRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
  };

  const markAsUnread = async (id) => {
    await notificationService.markAsUnread(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: false } : n))
    );
  };

  const markAllAsRead = async () => {
    const allIds = notifications.map((n) => n.id);
    await notificationService.markAllAsRead(allIds);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const updateStatus = async (id, newStatus) => {
    await notificationService.updateStatus(id, newStatus);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, status: newStatus } : n))
    );
  };

  const addReply = async (notificationId, replyText) => {
    const reply = await notificationService.addReply(notificationId, replyText, user);
    if (reply) {
      setNotifications((prev) =>
        prev.map((n) => {
          if (n.id === notificationId) {
            const currentReplies = n.replies || [];
            return { ...n, replies: [...currentReplies, reply] };
          }
          return n;
        })
      );
    }
    return reply;
  };

  // User-filtered notifications (Admin/Manager see all; regular employee sees only targeted to them or public)
  const visibleNotifications = React.useMemo(() => {
    return notifications.filter((n) => notificationService.isNotificationVisibleToUser(n, user));
  }, [notifications, user]);

  // MODULE NOTIFICATIONS ONLY (Tasks, workflow, leave requests/approvals, module updates, session alerts)
  const moduleNotifications = React.useMemo(() => {
    return visibleNotifications.filter((n) => notificationService.isModuleNotification(n));
  }, [visibleNotifications]);

  const moduleUnreadCount = React.useMemo(() => {
    return moduleNotifications.filter((n) => !n.is_read).length;
  }, [moduleNotifications]);

  // MAIL & ORDER ITEMS (All Mails, Orders, Sent, Draft)
  const mailItems = React.useMemo(() => {
    return visibleNotifications.filter((n) => notificationService.isMailItem(n));
  }, [visibleNotifications]);

  // Orders tab items (both order received notifications and order communications)
  const orderItems = React.useMemo(() => {
    return mailItems.filter((n) => notificationService.isOrderNotification(n));
  }, [mailItems]);

  // Sent mail items
  const sentMailItems = React.useMemo(() => {
    return mailItems.filter((n) => notificationService.isSentMail(n));
  }, [mailItems]);

  // Draft mail items
  const draftMailItems = React.useMemo(() => {
    return mailItems.filter((n) => notificationService.isDraftMail(n));
  }, [mailItems]);

  // Unread count specifically for Mails & Orders
  const mailUnreadCount = React.useMemo(() => {
    return mailItems.filter((n) => !n.is_read).length;
  }, [mailItems]);

  const unreadCount = visibleNotifications.filter((n) => !n.is_read).length;

  const sendMail = async (mailParams) => {
    const result = await notificationService.sendMail({
      ...mailParams,
      senderEmail: user?.email || mailParams.senderEmail || 'admin@processly.com',
    });
    if (result) {
      setNotifications((prev) => [result, ...prev]);
    }
    return result;
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications: visibleNotifications,
        allNotifications: notifications,
        unreadCount,
        moduleNotifications,
        moduleUnreadCount,
        mailItems,
        orderItems,
        sentMailItems,
        draftMailItems,
        mailUnreadCount,
        sendMail,
        loading,
        error,
        realtimeStatus,
        fetchNotifications,
        markAsRead,
        markAsUnread,
        markAllAsRead,
        updateStatus,
        addReply,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
