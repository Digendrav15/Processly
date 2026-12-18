import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Info,
  Users,
  ArrowLeft,
  ShieldCheck,
  Check,
  Image as ImageIcon,
  Video,
  Bot,
  UserCheck,
  Phone,
  MoreVertical,
  Bookmark,
  ChevronDown,
  Lock,
  Unlock,
  X
} from 'lucide-react';
import MessageBubble from './MessageBubble';
import MessageComposer from './MessageComposer';
import ForwardMessageModal from './ForwardMessageModal';
import TemplatesModal from './TemplatesModal';
import {
  sendWhatsAppMessage,
  addMessageReaction,
  deleteWhatsAppMessage,
  forwardWhatsAppMessage,
  toggleChatBotPause,
  getWhatsAppSettings
} from '../../services/whatsappStorageService';

function getDateLabel(isoString) {
  if (!isoString) return '';
  try {
    const dt = new Date(isoString);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (dt.toDateString() === today.toDateString()) return 'Today';
    if (dt.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return dt.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

export default function ChatWindow({
  chat,
  allChats,
  currentUser,
  onBackMobile,
  isSidebarOpen,
  onToggleSidebar,
  onToggleStatus
}) {
  const [replyingTo, setReplyingTo] = useState(null);
  const [forwardingMessage, setForwardingMessage] = useState(null);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [inChatSearch, setInChatSearch] = useState('');
  const [showSearchInput, setShowSearchInput] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const [nowTs, setNowTs] = useState(() => Date.now());
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowTs(Date.now());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Auto scroll to bottom
  const scrollToBottom = (behavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    scrollToBottom();
  }, [chat?.id, chat?.messages?.length]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2500);
  };

  if (!chat) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center bg-[#efeae2] dark:bg-[#0b141a] p-6 text-center select-none">
        <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-[#00a884] mb-4 shadow-inner">
          <svg className="w-10 h-10 fill-current" viewBox="0 0 24 24">
            <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.983.538 1.834.814 2.79.815 3.18 0 5.767-2.587 5.768-5.766.001-3.18-2.586-5.767-5.767-5.801zm3.376 8.214c-.149.42-.871.799-1.21.848-.339.05-.72.072-2.138-.517-1.745-.727-2.868-2.5-2.955-2.617-.087-.116-.708-.942-.708-1.799s.446-1.277.605-1.45c.159-.174.348-.217.464-.217.116 0 .232.002.333.007.106.005.249-.04.389.297.149.362.508 1.238.552 1.328.044.09.073.195.015.312-.058.116-.087.189-.174.29-.087.102-.183.228-.261.306-.087.087-.179.182-.077.357.102.174.453.748.971 1.21.67.597 1.233.782 1.408.87.174.087.276.073.378-.044.102-.116.436-.508.552-.682.116-.174.232-.145.39-.087.159.058 1.008.475 1.182.562.174.087.29.131.333.203.044.072.044.42-.105.84zM12 2C6.477 2 2 6.477 2 12c0 1.891.526 3.66 1.438 5.168L2 22l4.981-1.307A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2z" />
          </svg>
        </div>
        <h2 className="text-lg font-black text-slate-800 dark:text-white mb-1">
          WhatsApp Business for ERP
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mb-4 leading-relaxed">
          Select a customer from the left to start live chatting, share quotations, send approved templates, and manage broadcast groups.
        </p>
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-white/80 dark:bg-emerald-950/40 px-3.5 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-800/60 shadow-2xs">
          <ShieldCheck className="w-4 h-4" />
          <span>Meta Cloud API &amp; Webhook Ready</span>
        </div>
      </div>
    );
  }

  const settings = getWhatsAppSettings();
  const isGlobalBotEnabled = Boolean(settings?.autoReplyEnabled);
  const lastCustTime = chat.lastCustomerMessageAt ? new Date(chat.lastCustomerMessageAt).getTime() : 0;
  const is24hWindowOpen = lastCustTime > 0 && nowTs - lastCustTime < 24 * 60 * 60 * 1000;

  // Filter messages if search is active
  const displayedMessages = inChatSearch.trim()
    ? (chat.messages || []).filter(
        (m) =>
          m.text?.toLowerCase().includes(inChatSearch.toLowerCase()) ||
          m.fileName?.toLowerCase().includes(inChatSearch.toLowerCase())
      )
    : chat.messages || [];

  const handleSendMessage = async (payload) => {
    setReplyingTo(null);
    const sent = await sendWhatsAppMessage(chat.id, {
      ...payload,
      senderId: currentUser?.id || null,
      senderName: currentUser?.full_name || currentUser?.name || 'Administrator'
    });
    if (sent?.status === 'failed') {
      showToast(`WhatsApp API Error: ${sent.errorMessage || 'Failed to send'}`);
    }
  };

  const handleReactMessage = async (id, emoji) => {
    const res = await addMessageReaction(chat.id, id, emoji);
    if (res && res.ok === false && res.errorMessage) {
      showToast(`Reaction error: ${res.errorMessage}`);
    } else if (res?.removed) {
      showToast('Reaction removed');
    }
  };

  const handleToggleBotPause = async () => {
    const nextPaused = await toggleChatBotPause(chat.id);
    showToast(
      nextPaused
        ? 'AI Bot paused — Manual Mode active'
        : 'AI Bot resumed for this chat!'
    );
  };

  const handleCopyText = (text) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    showToast('Copied to clipboard!');
  };

  const handleForwardConfirm = (targetChatId, messageId) => {
    const success = forwardWhatsAppMessage(chat.id, targetChatId, messageId);
    if (success) {
      showToast('Message forwarded successfully!');
    }
  };

  const receivedImgs = (chat.messages || []).filter(
    (m) => m.sender === 'customer' && m.mediaType === 'image'
  ).length;
  const receivedVids = (chat.messages || []).filter(
    (m) => m.sender === 'customer' && m.mediaType === 'video'
  ).length;
  const telHref = chat.phone ? `tel:${String(chat.phone).replace(/[^\d+]/g, '')}` : null;

  return (
    <div className="flex-1 h-full flex flex-col bg-[#efeae2] dark:bg-[#0b141a] relative overflow-hidden">
      {/* Toast Notification Alert */}
      {toastMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900/90 text-white text-xs font-bold px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Sticky WhatsApp Header (Mobile Teal / Desktop Crisp Bar) */}
      <div className="px-2.5 sm:px-4 py-2.5 bg-[#008069] text-white md:bg-white md:text-slate-900 dark:bg-[#202c33] dark:text-white border-b border-emerald-700/30 md:border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 z-20 shadow-xs">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {/* Back button for Mobile */}
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden p-1.5 text-white hover:bg-white/15 rounded-full transition-colors cursor-pointer shrink-0"
              title="Back to chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          {/* Customer / Group Avatar + Name */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
            title="Open WhatsApp Profile & Media"
          >
            <div className="relative flex-shrink-0">
              <img
                src={chat.avatar}
                alt={chat.name}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-white/40 md:border-slate-200 dark:border-slate-700"
              />
              {chat.isGroup ? (
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-teal-600 text-white border border-white dark:border-[#202c33] flex items-center justify-center">
                  <Users className="w-2.5 h-2.5" />
                </span>
              ) : (
                is24hWindowOpen && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#25d366] border border-white dark:border-[#202c33]" />
                )
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-extrabold truncate">{chat.name}</h2>
                <span
                  className={`w-3.5 h-3.5 rounded-full text-white flex items-center justify-center text-[8px] font-black shrink-0 ${
                    chat.isGroup ? 'bg-teal-600' : 'bg-[#25d366]'
                  }`}
                >
                  {chat.isGroup ? 'G' : '✓'}
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/90 md:text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                {chat.isGroup ? (
                  <span className="truncate">
                    {chat.groupMembers?.length || 0} members •{' '}
                    {(chat.groupMembers || []).map((m) => m.name).slice(0, 3).join(', ')}
                  </span>
                ) : (
                  <>
                    <span className="font-mono">{chat.phone}</span>
                    <span className="hidden sm:inline">•</span>
                    <span className="hidden sm:inline truncate">
                      {chat.about || 'Tap for profile & shared media'}
                    </span>
                  </>
                )}
              </p>
            </div>
          </button>
        </div>

        {/* Right Header Action Icons */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 relative">
          {/* AI Chatbot Per-Chat Takeover Toggle */}
          {!chat.isGroup && (
            <button
              type="button"
              onClick={handleToggleBotPause}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                !isGlobalBotEnabled
                  ? 'bg-white/15 text-white border-white/25 md:bg-slate-100 md:text-slate-500 md:border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                  : chat.botPaused
                  ? 'bg-amber-400/20 text-amber-100 border-amber-300/40 md:bg-amber-50 md:text-amber-700 md:border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                  : 'bg-white/20 text-white border-white/30 md:bg-indigo-50 md:text-indigo-700 md:border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
              }`}
              title={
                !isGlobalBotEnabled
                  ? 'Global Chatbot OFF hai — WhatsApp Settings me ON karein'
                  : chat.botPaused
                  ? 'Manual Mode active — Click to resume AI Bot auto-reply'
                  : 'AI Bot active — Click to pause bot & handle manually'
              }
            >
              {chat.botPaused ? <UserCheck className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {!isGlobalBotEnabled ? 'Bot OFF' : chat.botPaused ? 'Manual Only' : 'AI Bot ON'}
              </span>
            </button>
          )}

          {/* Direct Call Icon on 1-to-1 Chats */}
          {!chat.isGroup && telHref && (
            <a
              href={telHref}
              className="p-2 rounded-full text-white hover:bg-white/15 md:text-slate-600 md:hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
              title={`Call ${chat.phone}`}
            >
              <Phone className="w-4 h-4" />
            </a>
          )}

          {/* 24h Meta Window Badge (Desktop) */}
          <span
            className={`hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              chat.isGroup
                ? 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800'
                : is24hWindowOpen
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
            }`}
          >
            {chat.isGroup
              ? 'Group Broadcast'
              : is24hWindowOpen
              ? 'Direct Meta • 24h Open'
              : 'Template Window'}
          </span>

          {/* Profile / Media Button (Desktop) */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className={`hidden sm:flex px-2.5 py-1.5 rounded-xl text-[11px] font-bold items-center gap-1.5 transition-colors cursor-pointer ${
              isSidebarOpen
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
            }`}
            title="View WhatsApp Profile, Shared Images/Videos & Groups"
          >
            {(receivedImgs > 0 || receivedVids > 0) && (
              <span className="inline-flex items-center gap-1.5 text-[10px] mr-0.5">
                <span className="inline-flex items-center gap-0.5">
                  <ImageIcon className="w-3 h-3 text-emerald-600" />
                  {receivedImgs}
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <Video className="w-3 h-3 text-indigo-500" />
                  {receivedVids}
                </span>
              </span>
            )}
            <Info className="w-4 h-4" />
            <span>{chat.isGroup ? 'Group Info' : 'Profile'}</span>
          </button>

          {/* Search Icon (Desktop) */}
          <button
            type="button"
            onClick={() => setShowSearchInput((v) => !v)}
            className="hidden sm:flex p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            title="Search conversation"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* More Overflow Menu (WhatsApp ⋮ Menu) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((v) => !v)}
              className="p-2 rounded-full text-white hover:bg-white/15 md:text-slate-600 md:hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="More options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowMoreMenu(false)} />
                <div className="absolute right-0 top-10 z-40 w-52 bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl py-1.5 text-xs text-slate-700 dark:text-slate-200 animate-in fade-in zoom-in-95 duration-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onToggleSidebar();
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Info className="w-4 h-4 text-emerald-600" />
                    <span>{chat.isGroup ? 'Group Info & Members' : 'View Contact & Media'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowSearchInput(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Search className="w-4 h-4 text-slate-500" />
                    <span>Search Messages</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowTemplatesModal(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Bookmark className="w-4 h-4 text-emerald-600" />
                    <span>Send Approved Template</span>
                  </button>
                  {!chat.isGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        handleToggleBotPause();
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2.5 cursor-pointer"
                    >
                      {chat.botPaused ? (
                        <Bot className="w-4 h-4 text-indigo-500" />
                      ) : (
                        <UserCheck className="w-4 h-4 text-amber-500" />
                      )}
                      <span>{chat.botPaused ? 'Turn ON AI Bot' : 'Pause Bot (Manual Mode)'}</span>
                    </button>
                  )}
                  {onToggleStatus && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        onToggleStatus(chat.id);
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2.5 border-t border-slate-100 dark:border-slate-700/60 mt-1 pt-2 cursor-pointer"
                    >
                      {chat.status === 'closed' ? (
                        <Unlock className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Lock className="w-4 h-4 text-rose-500" />
                      )}
                      <span>{chat.status === 'closed' ? 'Reopen Chat' : 'Close Chat'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Expandable In-Chat Search Bar */}
      {showSearchInput && (
        <div className="px-3 py-2 bg-white dark:bg-[#202c33] border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 z-10">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={inChatSearch}
            onChange={(e) => setInChatSearch(e.target.value)}
            placeholder="Search messages or files in this chat..."
            className="flex-1 text-xs bg-slate-100 dark:bg-[#2a3942] rounded-xl px-3 py-1.5 border-none focus:outline-none text-slate-800 dark:text-white"
            autoFocus
          />
          <button
            type="button"
            onClick={() => {
              setShowSearchInput(false);
              setInChatSearch('');
            }}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Scrollable Messages Stream with Authentic WhatsApp Background */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 py-3 sm:p-6 space-y-1.5 bg-[radial-gradient(#d5cfc4_1px,transparent_1px)] dark:bg-[radial-gradient(#1c272e_1px,transparent_1px)] [background-size:18px_18px]"
      >
        {chat.isGroup && (
          <div className="max-w-xl mx-auto p-2.5 rounded-xl bg-white/90 dark:bg-[#202c33]/90 border border-teal-200 dark:border-teal-800/60 text-[11px] text-teal-800 dark:text-teal-200 text-center shadow-2xs mb-2">
            <span className="font-bold">Broadcast Group:</span> Har member ko personal WhatsApp Business chat me message jata hai. 24h closed members ke liye <span className="font-bold">Templates (🔖)</span> use karein.
          </div>
        )}

        {/* Security Notice Pill */}
        <div className="flex justify-center my-2">
          <span className="px-3 py-1 rounded-lg text-[10px] font-medium bg-[#ffeecd]/95 dark:bg-[#182229]/95 text-slate-700 dark:text-amber-200/80 shadow-2xs">
            🔒 Messages are connected via Meta WhatsApp Cloud API
          </span>
        </div>

        {displayedMessages.map((msg, index) => {
          const prevMsg = displayedMessages[index - 1];
          const currentLabel = getDateLabel(msg.timestamp);
          const prevLabel = prevMsg ? getDateLabel(prevMsg.timestamp) : '';
          const showDatePill = currentLabel && currentLabel !== prevLabel;

          return (
            <React.Fragment key={msg.id}>
              {showDatePill && (
                <div className="flex justify-center my-3">
                  <span className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-white/95 dark:bg-[#182229] text-slate-600 dark:text-slate-300 shadow-2xs">
                    {currentLabel}
                  </span>
                </div>
              )}
              <MessageBubble
                message={msg}
                onReply={(m) => setReplyingTo(m)}
                onCopy={handleCopyText}
                onForward={(m) => setForwardingMessage(m)}
                onDelete={(id) => deleteWhatsAppMessage(chat.id, id)}
                onReact={handleReactMessage}
              />
            </React.Fragment>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* Floating Scroll-to-Bottom Button (WhatsApp Mobile Style) */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-24 right-4 z-20 w-9 h-9 rounded-full bg-white dark:bg-[#202c33] text-slate-600 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
          title="Jump to latest message"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      )}

      {/* Helpful 24h Template Prompt Banner when Window is Closed */}
      {!chat.isGroup && !is24hWindowOpen && (
        <div className="px-3 py-1.5 bg-amber-50/95 dark:bg-[#1f292e] border-t border-amber-200/80 dark:border-slate-700 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-amber-800 dark:text-amber-300 font-medium truncate">
            ⏳ 24h session closed — Nayi chat start karne ke liye Approved Template bhejein
          </span>
          <button
            type="button"
            onClick={() => setShowTemplatesModal(true)}
            className="px-2.5 py-1 rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white font-bold text-[10px] whitespace-nowrap cursor-pointer shrink-0"
          >
            Pick Template
          </button>
        </div>
      )}

      {/* Sticky WhatsApp Pill Composer */}
      <MessageComposer
        chatId={chat.id}
        onSendMessage={handleSendMessage}
        replyingTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)}
        onOpenTemplates={() => setShowTemplatesModal(true)}
      />

      {/* Forward Modal */}
      {forwardingMessage && (
        <ForwardMessageModal
          isOpen={true}
          onClose={() => setForwardingMessage(null)}
          message={forwardingMessage}
          chats={allChats}
          currentChatId={chat.id}
          onConfirmForward={handleForwardConfirm}
        />
      )}

      {/* Templates Modal */}
      {showTemplatesModal && (
        <TemplatesModal
          isOpen={true}
          onClose={() => setShowTemplatesModal(false)}
          onSelectTemplate={(templateText, tpl, templateParams = null) => {
            if (tpl?.metaTemplateId) {
              handleSendMessage({
                text: templateText,
                mediaType: 'template',
                templateName: tpl.name,
                templateLanguage: tpl.language || 'en',
                templateParams
              });
            } else {
              handleSendMessage({ text: templateText, mediaType: 'text' });
            }
            showToast('Template message sent!');
          }}
          customer={chat}
        />
      )}
    </div>
  );
}
