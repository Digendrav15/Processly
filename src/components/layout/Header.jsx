import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSystem } from '../../context/SystemContext';
import { ThemeToggle } from '../common/ThemeToggle';
import { GlobalSearchModal } from '../common/GlobalSearchModal';
import { formatRelativeTime } from '../../services/notificationService';
import {
  getWhatsAppSummary,
  syncWhatsAppChatsFromDB,
  subscribeWhatsAppRealtime,
  markChatAsRead,
  markAllWhatsAppChatsRead,
  buildDefaultAvatar
} from '../../services/whatsappStorageService';
import {
  Bell,
  Menu,
  User,
  LogOut,
  CheckCircle,
  Search,
  Plus,
  Calendar,
  Mail,
  MessageSquare,
  X,
  ArrowRight
} from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ComposeNotificationModal } from '../notifications/ComposeNotificationModal';
import { MailPopover } from '../mail/MailPopover';
import { ComposeMailModal } from '../mail/ComposeMailModal';

function playWhatsAppIncomingSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const playTone = (freq, startAt, dur) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startAt);
      gain.gain.setValueAtTime(0.08, ctx.currentTime + startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startAt + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startAt);
      osc.stop(ctx.currentTime + startAt + dur);
    };
    playTone(880, 0, 0.14);
    playTone(1174.66, 0.12, 0.22);
    setTimeout(() => {
      if (ctx.state !== 'closed') ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay restriction errors
  }
}

export function Header({ onOpenMobileMenu }) {
  const { user, isAdmin, isManager, logout, switchUser } = useAuth();
  const { currentSystem } = useSystem();
  const {
    notifications,
    unreadCount,
    moduleNotifications,
    moduleUnreadCount,
    mailUnreadCount,
    markAsRead,
    markAllAsRead
  } = useNotifications();
  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [showMailPopover, setShowMailPopover] = useState(false);
  const [showWaPopover, setShowWaPopover] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isComposeMailOpen, setIsComposeMailOpen] = useState(false);
  const [waSummary, setWaSummary] = useState(() => getWhatsAppSummary());
  const [waTopToast, setWaTopToast] = useState(null);
  const waToastTimerRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  const waUnreadCount = waSummary?.totalUnreadMessages || 0;
  const totalBellCount = moduleUnreadCount + waUnreadCount;

  const isMainDashboard = location.pathname === '/dashboard';
  const dashboardTitle = isAdmin ? 'Admin Dashboard' : isManager ? 'Manager Dashboard' : 'My Dashboard';
  const dashboardBadge = isAdmin ? 'All Systems Hub' : isManager ? 'Team Review' : 'My Workspace';

  // Global Ctrl + K / Cmd + K shortcut listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Global WhatsApp Realtime Sync + Top Slide-Down Notifications
  useEffect(() => {
    syncWhatsAppChatsFromDB().catch(() => {});
    const unsubscribeWa = subscribeWhatsAppRealtime();

    const syncSummary = () => setWaSummary(getWhatsAppSummary());

    const handleIncomingWa = (ev) => {
      const detail = ev?.detail;
      if (!detail) return;
      syncSummary();
      setWaTopToast(detail);
      playWhatsAppIncomingSound();

      if (waToastTimerRef.current) clearTimeout(waToastTimerRef.current);
      waToastTimerRef.current = setTimeout(() => {
        setWaTopToast(null);
      }, 6500);

      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new Notification(`WhatsApp: ${detail.customerName}`, {
            body: detail.text,
            icon: detail.avatar
          });
        } catch {
          // Ignore Notification constructor errors
        }
      }
    };

    const pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncWhatsAppChatsFromDB().catch(() => {});
      }
    }, 5000);

    window.addEventListener('whatsapp_storage_update', syncSummary);
    window.addEventListener('whatsapp_incoming_notification', handleIncomingWa);
    return () => {
      clearInterval(pollTimer);
      if (waToastTimerRef.current) clearTimeout(waToastTimerRef.current);
      window.removeEventListener('whatsapp_storage_update', syncSummary);
      window.removeEventListener('whatsapp_incoming_notification', handleIncomingWa);
      unsubscribeWa();
    };
  }, []);

  const handleOpenWhatsAppChat = (chatId) => {
    setShowWaPopover(false);
    setShowNotifPopover(false);
    setWaTopToast(null);
    if (chatId) {
      markChatAsRead(chatId);
    }
    if (location.pathname === '/whatsapp/inbox') {
      if (chatId) {
        window.dispatchEvent(new CustomEvent('wa_select_chat', { detail: { chatId } }));
      }
    } else {
      navigate(chatId ? `/whatsapp/inbox?chat=${encodeURIComponent(chatId)}` : '/whatsapp/inbox');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <>
      <GlobalSearchModal isOpen={showGlobalSearch} onClose={() => setShowGlobalSearch(false)} />
      <ComposeNotificationModal isOpen={isComposeOpen} onClose={() => setIsComposeOpen(false)} />
      <ComposeMailModal isOpen={isComposeMailOpen} onClose={() => setIsComposeMailOpen(false)} />

      {/* Top-Side Slide-Down Live WhatsApp Notification Banner */}
      {waTopToast && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] w-[calc(100vw-1.5rem)] max-w-md animate-in slide-in-from-top-4 fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border-2 border-emerald-500/80 rounded-2xl shadow-2xl p-3 flex items-center gap-3">
            <img
              src={waTopToast.avatar || buildDefaultAvatar(waTopToast.customerName)}
              alt={waTopToast.customerName}
              className="w-10 h-10 rounded-full object-cover border border-emerald-500 shrink-0"
            />
            <button
              type="button"
              onClick={() => handleOpenWhatsAppChat(waTopToast.chatId)}
              className="flex-1 min-w-0 text-left cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider shrink-0">
                  WhatsApp
                </span>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {waTopToast.customerName}
                </p>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1 mt-0.5">
                {waTopToast.text}
              </p>
            </button>
            <button
              type="button"
              onClick={() => handleOpenWhatsAppChat(waTopToast.chatId)}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <span>Reply</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setWaTopToast(null)}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer shrink-0"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 md:px-8 flex items-center justify-between sticky top-0 z-30 shadow-xs">
        {/* Left Mobile Menu Toggle + Title */}
        <div className="flex items-center space-x-3">
          <button
            onClick={onOpenMobileMenu}
            className="md:hidden p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="hidden sm:block">
            <p className="text-xs text-slate-400 dark:text-slate-500 font-medium">Processly</p>
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <span>{isMainDashboard ? dashboardTitle : currentSystem.name}</span>
              <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium px-2 py-0.5 rounded-full">
                {isMainDashboard ? dashboardBadge : currentSystem.badge}
              </span>
            </h2>
          </div>
        </div>

        {/* Center Quick Search Bar (Ctrl + K) */}
        <button
          onClick={() => setShowGlobalSearch(true)}
          className="hidden md:flex items-center gap-2.5 px-3.5 py-1.5 bg-slate-100/80 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-slate-500 dark:text-slate-400 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs font-medium transition-all cursor-pointer shadow-xs w-64 lg:w-96 justify-between group"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors shrink-0" />
            <span className="truncate">Search Orders, Leads, POs, Employees...</span>
          </div>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-500 shadow-2xs shrink-0">
            Ctrl K
          </kbd>
        </button>

        {/* Right Controls */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          {/* Mobile Search Button */}
          <button
            onClick={() => setShowGlobalSearch(true)}
            className="md:hidden p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 relative transition-colors"
            title="Global Search (Ctrl + K)"
          >
            <Search className="w-5 h-5" />
          </button>

          {/* Dark Mode Toggle */}
          <ThemeToggle />

          {/* WhatsApp Live Incoming Messages Popover */}
          <div className="relative">
            <button
              onClick={() => {
                setShowWaPopover(!showWaPopover);
                setShowNotifPopover(false);
                setShowMailPopover(false);
              }}
              className={`p-2 rounded-xl relative transition-all cursor-pointer ${
                showWaPopover
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200 shadow-2xs'
                  : waUnreadCount > 0
                  ? 'text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="WhatsApp Unread Messages"
            >
              <MessageSquare className="w-5 h-5" />
              {waUnreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black flex items-center justify-center rounded-full ring-2 ring-white dark:ring-slate-900 shadow-xs animate-pulse">
                  {waUnreadCount}
                </span>
              )}
            </button>

            {showWaPopover && (
              <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] sm:w-88 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                      WhatsApp Messages
                    </h4>
                    {waUnreadCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-500 text-white">
                        {waUnreadCount}
                      </span>
                    )}
                  </div>
                  {waUnreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllWhatsAppChatsRead()}
                      className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline flex items-center space-x-1 font-semibold cursor-pointer"
                    >
                      <CheckCircle className="w-3 h-3" />
                      <span>Mark read</span>
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {(!waSummary?.unreadChats || waSummary.unreadChats.length === 0) ? (
                    <div className="p-6 text-center space-y-1">
                      <p className="text-xs font-semibold text-slate-500">No unread WhatsApp messages</p>
                      <p className="text-[11px] text-slate-400">
                        Naye customer WhatsApp messages turant yahan dikhenge.
                      </p>
                    </div>
                  ) : (
                    waSummary.unreadChats.map((wc) => (
                      <div
                        key={wc.chatId}
                        onClick={() => handleOpenWhatsAppChat(wc.chatId)}
                        className="p-3 hover:bg-emerald-50/50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors flex items-start gap-2.5"
                      >
                        <img
                          src={wc.avatar || buildDefaultAvatar(wc.name)}
                          alt={wc.name}
                          className="w-9 h-9 rounded-full object-cover border border-emerald-500 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {wc.name}
                            </p>
                            <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[9px] font-black shrink-0">
                              {wc.unreadCount} new
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-1">
                            {wc.lastMessage || 'New incoming message'}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {wc.phone} • {formatRelativeTime(wc.lastMessageTime)}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 text-center bg-slate-50 dark:bg-slate-800/50">
                  <button
                    type="button"
                    onClick={() => handleOpenWhatsAppChat(null)}
                    className="text-xs text-emerald-600 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                  >
                    Open WhatsApp Inbox
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mail & Orders Popover (All Mails, Orders, Sent, Draft) */}
          <div className="relative">
            <button
              onClick={() => {
                setShowMailPopover(!showMailPopover);
                setShowNotifPopover(false);
                setShowWaPopover(false);
              }}
              className={`p-2 rounded-xl relative transition-all cursor-pointer ${
                showMailPopover
                  ? 'bg-violet-100 text-violet-900 dark:bg-violet-950/80 dark:text-violet-200 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Mail & Orders (All Mails, Orders, Sent, Draft)"
            >
              <Mail className="w-5 h-5" />
              {mailUnreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 bg-violet-600 text-white text-[9px] font-black flex items-center justify-center rounded-full ring-2 ring-white dark:ring-slate-900 shadow-xs animate-pulse">
                  {mailUnreadCount}
                </span>
              )}
            </button>

            <MailPopover
              isOpen={showMailPopover}
              onClose={() => setShowMailPopover(false)}
              onOpenCompose={() => setIsComposeMailOpen(true)}
            />
          </div>

          {/* Module Notifications Popover (Includes WhatsApp + Module Alerts) */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifPopover(!showNotifPopover);
                setShowMailPopover(false);
                setShowWaPopover(false);
              }}
              className={`p-2 rounded-xl relative transition-all cursor-pointer ${
                showNotifPopover
                  ? 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/80 dark:text-indigo-200 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Module & WhatsApp Alerts"
            >
              <Bell className="w-5 h-5" />
              {totalBellCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black flex items-center justify-center rounded-full ring-2 ring-white dark:ring-slate-900 shadow-xs animate-pulse">
                  {totalBellCount}
                </span>
              )}
            </button>

            {showNotifPopover && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">Module Alerts</h4>
                    {totalBellCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-500 text-white">
                        {totalBellCount}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {(isAdmin || isManager) && (
                      <button
                        onClick={() => {
                          setShowNotifPopover(false);
                          setIsComposeOpen(true);
                        }}
                        className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors shadow-2xs"
                        title="Create targeted module notification"
                      >
                        <Plus className="w-3 h-3" />
                        <span>New</span>
                      </button>
                    )}
                    {totalBellCount > 0 && (
                      <button
                        onClick={() => {
                          markAllAsRead();
                          markAllWhatsAppChatsRead();
                        }}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center space-x-1 font-semibold cursor-pointer"
                      >
                        <CheckCircle className="w-3 h-3" />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {waSummary?.unreadChats?.map((wc) => (
                    <div
                      key={`wa-${wc.chatId}`}
                      onClick={() => handleOpenWhatsAppChat(wc.chatId)}
                      className="p-3.5 bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-100/60 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 line-clamp-1">
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>WhatsApp: {wc.name}</span>
                        </p>
                        <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-emerald-600 text-white shrink-0">
                          {wc.unreadCount} new
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                        {wc.lastMessage || 'New WhatsApp message received'}
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                          {wc.phone}
                        </span>
                        <span className="text-[10px] text-slate-400 ml-auto">
                          {formatRelativeTime(wc.lastMessageTime)}
                        </span>
                      </div>
                    </div>
                  ))}
                  {moduleNotifications.length === 0 && (!waSummary?.unreadChats || waSummary.unreadChats.length === 0) ? (
                    <div className="p-6 text-center space-y-1">
                      <p className="text-xs font-semibold text-slate-500">No module notifications</p>
                      <p className="text-[11px] text-slate-400">Only module alerts, task updates, and system notices appear here.</p>
                    </div>
                  ) : (
                    moduleNotifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          markAsRead(n.id);
                          setShowNotifPopover(false);
                          if (n.link_url) navigate(n.link_url);
                          else navigate('/notifications');
                        }}
                        className={`p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors ${
                          !n.is_read ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">{n.title}</p>
                          {!n.is_read && (
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0"></span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          {(n.sender_email || n.email) && (
                            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono truncate max-w-[170px]">
                              {n.sender_email || n.email}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400 ml-auto">
                            {formatRelativeTime(n.created_at)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="p-2 border-t border-slate-100 dark:border-slate-800 text-center bg-slate-50 dark:bg-slate-800/50 flex items-center justify-around text-xs">
                  <Link
                    to="/notifications"
                    onClick={() => setShowNotifPopover(false)}
                    className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                  >
                    View All Module Alerts
                  </Link>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <Link
                    to="/mail"
                    onClick={() => setShowNotifPopover(false)}
                    className="text-xs text-violet-600 dark:text-violet-400 font-semibold hover:underline"
                  >
                    Open Mail Center
                  </Link>
                </div>
              </div>
            )}
          </div>

        {/* User Profile Menu */}
        <div className="relative">
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center space-x-2.5 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user?.full_name || 'User'}
                className="w-8 h-8 rounded-lg object-cover ring-2 ring-indigo-500/30"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-extrabold flex items-center justify-center text-xs shadow-xs ring-2 ring-indigo-500/30">
                {user?.full_name
                  ? user.full_name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()
                  : 'U'}
              </div>
            )}
            <div className="hidden md:block text-left">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight">
                {user?.full_name || 'User Profile'}
              </p>
              <p className="text-[10px] text-slate-400 font-medium">
                {user?.designation || user?.department || user?.role || 'Employee'}
              </p>
            </div>
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl z-50 py-1 overflow-hidden animate-in fade-in-50 duration-150">
              <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50">
                <div className="flex items-center gap-3">
                  {user?.avatar_url ? (
                    <img
                      src={user.avatar_url}
                      alt={user.full_name}
                      className="w-10 h-10 rounded-xl object-cover ring-2 ring-indigo-500/30"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-extrabold flex items-center justify-center text-sm shadow-md shrink-0">
                      {user?.full_name
                        ? user.full_name
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()
                        : 'U'}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {user?.full_name || 'Authenticated User'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user?.email}
                    </p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                        {user?.role || 'User'}
                      </span>
                      {user?.employee_id && (
                        <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          {user.employee_id}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Department & Designation Details */}
              <div className="px-4 py-2.5 text-xs border-b border-slate-100 dark:border-slate-800 space-y-1.5 text-slate-600 dark:text-slate-300">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Department:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {user?.department || 'Operations'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Designation:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {user?.designation || 'Associate'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Systems Access:</span>
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">
                    {user?.allowed_systems
                      ? `${user.allowed_systems.length} Systems`
                      : user?.allowedModules
                      ? `${user.allowedModules.length} Systems`
                      : 'Full Access'}
                  </span>
                </div>
              </div>

              <Link
                to="/profile"
                onClick={() => setShowProfileMenu(false)}
                className="flex items-center space-x-2.5 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <User className="w-4 h-4 text-slate-400" />
                <span>My Profile & Requests</span>
              </Link>

              <Link
                to="/profile?tab=calendar"
                onClick={() => setShowProfileMenu(false)}
                className="flex items-center space-x-2.5 px-4 py-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
              >
                <Calendar className="w-4 h-4 text-indigo-500" />
                <span>My Task Calendar (Date-wise)</span>
              </Link>

              <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
    </>
  );
}
