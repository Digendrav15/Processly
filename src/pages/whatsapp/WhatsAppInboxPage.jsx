import React, { useState, useEffect } from 'react';
import ChatList from '../../components/whatsapp/ChatList';
import ChatWindow from '../../components/whatsapp/ChatWindow';
import CustomerInfoSidebar from '../../components/whatsapp/CustomerInfoSidebar';
import CreateGroupModal from '../../components/whatsapp/CreateGroupModal';
import WhatsAppBusinessProfileModal from '../../components/whatsapp/WhatsAppBusinessProfileModal';
import {
  getWhatsAppChats,
  markChatAsRead,
  toggleChatStatus,
  initWhatsAppFromSupabase,
  syncWhatsAppChatsFromDB,
  subscribeWhatsAppRealtime,
  createOrOpenWhatsAppChat,
  createWhatsAppGroup,
  fetchWhatsAppBusinessProfile
} from '../../services/whatsappStorageService';
import { useAuth } from '../../context/AuthContext';
import { X, MessageSquarePlus, Phone, User, Building2 } from 'lucide-react';

export default function WhatsAppInboxPage() {
  const { user } = useAuth();
  const [chats, setChats] = useState([]);
  const [selectedChatId, setSelectedChatId] = useState(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('chat');
  });
  const [isCustomerSidebarOpen, setIsCustomerSidebarOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [businessProfile, setBusinessProfile] = useState(null);

  // Modals
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [groupInitialMembers, setGroupInitialMembers] = useState([]);
  const [showBusinessProfileModal, setShowBusinessProfileModal] = useState(false);
  const [newChatForm, setNewChatForm] = useState({ name: '', phone: '', company: '' });
  const [creatingChat, setCreatingChat] = useState(false);
  const [newChatError, setNewChatError] = useState('');

  useEffect(() => {
    const paramChatId = new URLSearchParams(window.location.search).get('chat');
    const cached = getWhatsAppChats();
    setChats(cached);

    const hasAnyUnread = cached.some((c) => (c.unreadCount || 0) > 0);
    if (paramChatId) {
      markChatAsRead(paramChatId);
    } else if (cached.length > 0 && window.innerWidth >= 768 && !hasAnyUnread) {
      setSelectedChatId(cached[0].id);
    }

    initWhatsAppFromSupabase().then(({ chats: syncedChats }) => {
      if (Array.isArray(syncedChats)) {
        setChats(syncedChats);
        const syncedHasUnread = syncedChats.some((c) => (c.unreadCount || 0) > 0);
        setSelectedChatId((prev) => {
          if (prev && syncedChats.some((c) => c.id === prev)) return prev;
          return syncedChats.length > 0 && window.innerWidth >= 768 && !syncedHasUnread
            ? syncedChats[0].id
            : null;
        });
      }
    });

    fetchWhatsAppBusinessProfile()
      .then((prof) => {
        if (prof) setBusinessProfile(prof);
      })
      .catch(() => {});

    const unsubscribeRealtime = subscribeWhatsAppRealtime();
    const handleUpdate = () => {
      setChats(getWhatsAppChats());
    };

    // Fallback periodic sync in case Supabase Realtime publication is not enabled on whatsapp tables
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncWhatsAppChatsFromDB().catch(() => {});
      }
    }, 5000);

    const handleOpenNewChatEvent = () => setShowNewChatModal(true);
    const handleSelectChatEvent = (ev) => {
      const targetId = ev?.detail?.chatId;
      if (!targetId) return;
      setSelectedChatId(targetId);
      markChatAsRead(targetId);
    };

    window.addEventListener('whatsapp_storage_update', handleUpdate);
    window.addEventListener('wa_open_new_chat', handleOpenNewChatEvent);
    window.addEventListener('wa_select_chat', handleSelectChatEvent);
    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('whatsapp_storage_update', handleUpdate);
      window.removeEventListener('wa_open_new_chat', handleOpenNewChatEvent);
      window.removeEventListener('wa_select_chat', handleSelectChatEvent);
      unsubscribeRealtime();
    };
  }, []);

  const handleRefreshChats = async () => {
    setIsRefreshing(true);
    try {
      const synced = await syncWhatsAppChatsFromDB();
      if (Array.isArray(synced)) setChats(synced);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectChat = (id) => {
    setSelectedChatId(id);
    markChatAsRead(id);
  };

  const handleCreateNewChat = async (e) => {
    e.preventDefault();
    setNewChatError('');
    if (!newChatForm.phone.trim()) {
      setNewChatError('WhatsApp phone number is required.');
      return;
    }

    setCreatingChat(true);
    try {
      const created = await createOrOpenWhatsAppChat({
        name: newChatForm.name.trim() || newChatForm.phone.trim(),
        phone: newChatForm.phone.trim(),
        company: newChatForm.company.trim()
      });
      setChats(getWhatsAppChats());
      setSelectedChatId(created.id);
      setShowNewChatModal(false);
      setNewChatForm({ name: '', phone: '', company: '' });
    } catch (err) {
      setNewChatError(err.message || 'Unable to create chat.');
    } finally {
      setCreatingChat(false);
    }
  };

  const handleCreateGroup = async ({ name, description, members }) => {
    const createdGroup = await createWhatsAppGroup({
      name,
      description,
      members,
      createdBy: user?.full_name || user?.name || 'Administrator'
    });
    setChats(getWhatsAppChats());
    if (createdGroup?.id) {
      setSelectedChatId(createdGroup.id);
    }
  };

  const selectedChat = chats.find((c) => c.id === selectedChatId) || null;

  return (
    <div className="h-[calc(100dvh-4rem)] max-w-full overflow-hidden flex bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 relative">
      {/* Column 1: Chat List (Left) */}
      <div
        className={`${
          selectedChatId ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 flex-col flex-shrink-0 h-full`}
      >
        <ChatList
          chats={chats}
          selectedChatId={selectedChatId}
          onSelectChat={handleSelectChat}
          onNewChat={() => setShowNewChatModal(true)}
          onNewGroup={() => {
            setGroupInitialMembers([]);
            setShowCreateGroupModal(true);
          }}
          onRefresh={handleRefreshChats}
          isRefreshing={isRefreshing}
          businessProfile={businessProfile}
          onOpenBusinessProfile={() => setShowBusinessProfileModal(true)}
        />
      </div>

      {/* Column 2: Chat Window (Fullscreen Mobile / Center Desktop) */}
      <div
        className={`${
          !selectedChatId
            ? 'hidden md:flex'
            : 'fixed inset-0 z-40 h-[100dvh] md:static md:z-auto md:h-full flex'
        } flex-1 flex-col min-w-0`}
      >
        <ChatWindow
          key={selectedChatId || 'empty'}
          chat={selectedChat}
          allChats={chats}
          currentUser={user}
          onBackMobile={() => setSelectedChatId(null)}
          isSidebarOpen={isCustomerSidebarOpen}
          onToggleSidebar={() => setIsCustomerSidebarOpen(!isCustomerSidebarOpen)}
          onToggleStatus={(chatId) => toggleChatStatus(chatId)}
        />
      </div>

      {/* Column 3: WhatsApp Contact / Group Info Drawer */}
      {selectedChat && isCustomerSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:static lg:z-auto flex h-full w-full sm:w-auto shadow-2xl lg:shadow-none justify-end bg-black/40 lg:bg-transparent">
          <CustomerInfoSidebar
            key={selectedChat.id}
            chat={selectedChat}
            allChats={chats}
            isOpen={isCustomerSidebarOpen}
            onClose={() => setIsCustomerSidebarOpen(false)}
            onToggleStatus={(chatId) => toggleChatStatus(chatId)}
            onSelectChat={(id) => handleSelectChat(id)}
            onOpenCreateGroup={(memberIds = []) => {
              setGroupInitialMembers(memberIds);
              setShowCreateGroupModal(true);
            }}
          />
        </div>
      )}

      {/* WhatsApp Business Profile Modal */}
      <WhatsAppBusinessProfileModal
        isOpen={showBusinessProfileModal}
        onClose={() => setShowBusinessProfileModal(false)}
        onProfileLoaded={(prof) => setBusinessProfile(prof)}
      />

      {/* Create WhatsApp Group Modal */}
      <CreateGroupModal
        key={groupInitialMembers.join(',') || 'new-group'}
        isOpen={showCreateGroupModal}
        onClose={() => setShowCreateGroupModal(false)}
        contacts={chats}
        initialMemberIds={groupInitialMembers}
        onCreateGroup={handleCreateGroup}
      />

      {/* New WhatsApp Conversation Modal */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600">
                  <MessageSquarePlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Start New WhatsApp Chat
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Saves contact to Supabase & sends via Meta Cloud API
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNewChat} className="p-5 space-y-4 text-xs">
              {newChatError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 font-semibold">
                  {newChatError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  WhatsApp Number (with Country Code) *
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={newChatForm.phone}
                    onChange={(e) => setNewChatForm({ ...newChatForm, phone: e.target.value })}
                    placeholder="e.g. +91 9820012345"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Customer / Contact Name
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={newChatForm.name}
                    onChange={(e) => setNewChatForm({ ...newChatForm, name: e.target.value })}
                    placeholder="e.g. Rajesh Sharma"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Company Name
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={newChatForm.company}
                    onChange={(e) => setNewChatForm({ ...newChatForm, company: e.target.value })}
                    placeholder="e.g. Acme Infra Pvt Ltd"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewChatModal(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingChat}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl disabled:opacity-60"
                >
                  {creatingChat ? 'Creating...' : 'Start Chat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
