import React, { useState, useRef, useEffect } from 'react';
import {
  Check,
  CheckCheck,
  Reply,
  Copy,
  Forward,
  Trash2,
  FileText,
  Download,
  Play,
  Pause,
  Smile,
  AlertCircle,
  X,
  ExternalLink,
  ChevronDown
} from 'lucide-react';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];

function renderWhatsAppInlineText(rawText, isAgent) {
  if (!rawText) return null;
  const parts = String(rawText).split(
    /(https?:\/\/[^\s]+|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|```[^`\n]+```|`[^`\n]+`)/gi
  );

  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`underline break-all font-medium ${
            isAgent
              ? 'text-sky-700 dark:text-sky-300'
              : 'text-[#027eb5] dark:text-[#53bdeb]'
          }`}
        >
          {part}
        </a>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <strong key={idx}>{part.slice(1, -1)}</strong>;
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('~') && part.endsWith('~') && part.length > 2) {
      return <s key={idx}>{part.slice(1, -1)}</s>;
    }
    if (part.startsWith('```') && part.endsWith('```') && part.length > 6) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[11px]"
        >
          {part.slice(3, -3)}
        </code>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function MessageBubble({
  message,
  onReply,
  onCopy,
  onForward,
  onDelete,
  onReact
}) {
  const [showMenu, setShowMenu] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioDuration, setAudioDuration] = useState('');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const audioRef = useRef(null);

  const isAgent = message.sender === 'agent';

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    const onEnded = () => setIsPlayingAudio(false);
    const onLoaded = () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        const mins = Math.floor(audio.duration / 60);
        const secs = Math.floor(audio.duration % 60);
        setAudioDuration(`${mins}:${secs < 10 ? `0${secs}` : secs}`);
      }
    };
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('loadedmetadata', onLoaded);
    return () => {
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('loadedmetadata', onLoaded);
    };
  }, [message.mediaUrl]);

  const toggleAudioPlay = () => {
    const audio = audioRef.current;
    if (!audio || !message.mediaUrl) {
      setIsPlayingAudio((p) => !p);
      return;
    }
    if (isPlayingAudio) {
      audio.pause();
      setIsPlayingAudio(false);
    } else {
      audio.play().catch(() => {});
      setIsPlayingAudio(true);
    }
  };

  const formatMessageTime = (isoString) => {
    if (!isoString) return '';
    try {
      const dt = new Date(isoString);
      return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const renderStatusTicks = () => {
    if (!isAgent) return null;
    if (message.status === 'failed') {
      return (
        <span
          className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-300 ml-1"
          title={message.errorMessage || 'Failed to deliver via WhatsApp API'}
        >
          <AlertCircle className="w-3.5 h-3.5 inline" />
        </span>
      );
    }
    if (message.status === 'read') {
      return <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] inline ml-1" />;
    }
    if (message.status === 'delivered') {
      return <CheckCheck className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 inline ml-1" />;
    }
    return <Check className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 inline ml-1" />;
  };

  // Normalize reactions (supports ['👍'] or [{ emoji: '👍', by: 'agent' | 'customer' }])
  const reactionGroups = (message.reactions || []).reduce((acc, item) => {
    const emoji = typeof item === 'string' ? item : item?.emoji;
    const by = typeof item === 'object' && item?.by ? item.by : null;
    if (!emoji) return acc;
    if (!acc[emoji]) acc[emoji] = { count: 0, hasAgent: false, hasCustomer: false };
    acc[emoji].count += 1;
    if (by === 'agent') acc[emoji].hasAgent = true;
    if (by === 'customer') acc[emoji].hasCustomer = true;
    return acc;
  }, {});

  const closeMenu = () => {
    setShowMenu(false);
    setShowEmojiPicker(false);
  };

  return (
    <div
      className={`group relative flex flex-col mb-2.5 ${
        isAgent ? 'items-end' : 'items-start'
      }`}
    >
      {/* Floating Tap/Chevron Reaction & Action Menu (Works seamlessly on Mobile & Desktop) */}
      {showMenu && (
        <>
          <div className="fixed inset-0 z-20" onClick={closeMenu} />
          <div
            className={`absolute -top-9 z-30 flex items-center gap-0.5 bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 rounded-full px-2 py-1 shadow-xl animate-in fade-in zoom-in-95 duration-150 ${
              isAgent ? 'right-1' : 'left-1'
            }`}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                title="React"
                className="p-1.5 rounded-full text-slate-600 dark:text-slate-200 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Smile className="w-4 h-4" />
              </button>

              {showEmojiPicker && (
                <div
                  className={`absolute bottom-10 z-40 flex items-center gap-1 bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 rounded-full p-1.5 shadow-2xl ${
                    isAgent ? 'right-0' : 'left-0'
                  }`}
                >
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onReact(message.id, emoji);
                        closeMenu();
                      }}
                      className="hover:scale-125 transition-transform p-1 text-base leading-none cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onReply(message);
                closeMenu();
              }}
              title="Reply"
              className="p-1.5 rounded-full text-slate-600 dark:text-slate-200 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Reply className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                onCopy(message.text || message.fileName);
                closeMenu();
              }}
              title="Copy Text"
              className="p-1.5 rounded-full text-slate-600 dark:text-slate-200 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Copy className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                onForward(message);
                closeMenu();
              }}
              title="Forward"
              className="p-1.5 rounded-full text-slate-600 dark:text-slate-200 hover:text-purple-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Forward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                onDelete(message.id);
                closeMenu();
              }}
              title="Delete"
              className="p-1.5 rounded-full text-slate-600 dark:text-slate-200 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </>
      )}

      {/* Authentic WhatsApp Bubble Container */}
      <div
        className={`relative max-w-[85%] sm:max-w-md md:max-w-lg rounded-2xl px-3 py-2 shadow-xs text-xs sm:text-[13.5px] ${
          isAgent
            ? 'bg-[#d9fdd3] text-slate-900 dark:bg-[#005c4b] dark:text-slate-100 rounded-tr-xs'
            : 'bg-white text-slate-900 dark:bg-[#202c33] dark:text-slate-100 border border-slate-200/40 dark:border-slate-700/40 rounded-tl-xs'
        }`}
      >
        {/* Top-right Chevron trigger (Always reachable by tap on Mobile & hover on Desktop) */}
        <button
          type="button"
          onClick={() => setShowMenu((prev) => !prev)}
          className={`absolute top-1 right-1 p-1 rounded-full transition-opacity cursor-pointer ${
            showMenu ? 'opacity-100' : 'opacity-60 md:opacity-0 md:group-hover:opacity-100'
          } ${
            isAgent
              ? 'text-emerald-900/70 dark:text-emerald-100/80 hover:bg-black/5 dark:hover:bg-white/10'
              : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/60'
          }`}
          title="React, Reply, Forward or Delete"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        {message.isForwarded && (
          <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-300/80 italic mb-1 pr-5">
            <Forward className="w-3 h-3" />
            <span>Forwarded</span>
          </div>
        )}

        {isAgent && message.senderName && (
          <div className="flex items-center gap-1.5 mb-0.5 pr-5">
            <p className="text-[10.5px] font-bold text-emerald-800 dark:text-emerald-200">
              {message.senderName}
            </p>
            {(message.templateParams?.isBot || message.senderName === 'AI WhatsApp Bot') && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-indigo-600 text-white">
                AI Bot
              </span>
            )}
          </div>
        )}

        {message.replyTo && (
          <div
            className={`mb-2 p-2 rounded-lg border-l-4 text-xs ${
              isAgent
                ? 'bg-emerald-900/10 dark:bg-black/20 border-emerald-600 dark:border-emerald-300 text-slate-700 dark:text-slate-100'
                : 'bg-slate-100 dark:bg-black/20 border-[#00a884] text-slate-700 dark:text-slate-200'
            }`}
          >
            <p className="font-bold text-[11px] text-emerald-700 dark:text-emerald-300">
              {message.replyTo.sender === 'agent' ? 'You' : 'Customer'}
            </p>
            <p className="truncate line-clamp-1 opacity-85 text-[11px]">
              {message.replyTo.text || `[${message.replyTo.mediaType || 'Attachment'}]`}
            </p>
          </div>
        )}

        {/* Image Attachment */}
        {message.mediaType === 'image' && message.mediaUrl && (
          <div className="mb-1.5 overflow-hidden rounded-xl relative">
            <img
              src={message.mediaUrl}
              alt={message.fileName || 'Image'}
              className="max-h-64 w-full object-cover rounded-xl cursor-pointer hover:opacity-95 transition-opacity"
              onClick={() => setLightboxOpen(true)}
            />
          </div>
        )}

        {/* Video Attachment */}
        {message.mediaType === 'video' && message.mediaUrl && (
          <div className="mb-1.5 overflow-hidden rounded-xl bg-black/90">
            <video
              src={message.mediaUrl}
              controls
              preload="metadata"
              className="max-h-64 w-full rounded-xl"
            />
          </div>
        )}

        {/* Document / PDF / Excel Attachment */}
        {message.mediaType === 'document' && (
          <div
            className={`mb-1.5 p-2.5 rounded-xl flex items-center justify-between gap-3 ${
              isAgent ? 'bg-black/5 dark:bg-black/25' : 'bg-slate-100 dark:bg-black/25'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-lg bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{message.fileName || 'Document'}</p>
                <p className="text-[10px] opacity-75">{message.fileSize || 'File'}</p>
              </div>
            </div>
            {message.mediaUrl ? (
              <a
                href={message.mediaUrl}
                download={message.fileName || 'document'}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
                title="Download File"
              >
                <Download className="w-4 h-4" />
              </a>
            ) : (
              <span className="text-[10px] opacity-70">No file URL</span>
            )}
          </div>
        )}

        {/* Audio / Voice Note */}
        {message.mediaType === 'audio' && (
          <div
            className={`mb-1.5 p-2.5 rounded-xl flex items-center gap-3 min-w-[210px] ${
              isAgent ? 'bg-black/5 dark:bg-black/25' : 'bg-slate-100 dark:bg-black/25'
            }`}
          >
            {message.mediaUrl && <audio ref={audioRef} src={message.mediaUrl} preload="metadata" />}
            <button
              type="button"
              onClick={toggleAudioPlay}
              className="p-2 rounded-full flex-shrink-0 bg-[#00a884] text-white cursor-pointer"
            >
              {isPlayingAudio ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <div className="flex-1 space-y-1">
              <div className="flex items-center gap-0.5 h-4">
                {[40, 70, 30, 90, 60, 100, 45, 80, 20, 65, 85, 35, 75, 50, 95].map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`w-1 rounded-full bg-[#00a884] ${isPlayingAudio ? 'animate-pulse' : ''}`}
                  />
                ))}
              </div>
              <p className="text-[10px] opacity-75">
                Voice Note {audioDuration ? `• ${audioDuration}` : message.fileSize ? `• ${message.fileSize}` : ''}
              </p>
            </div>
          </div>
        )}

        {/* Rich WhatsApp Formatted Text Content (*bold*, _italic_, ~strike~, `code`, clickable URLs) */}
        {message.text && (
          <p className="whitespace-pre-wrap break-words leading-relaxed select-text pr-4">
            {renderWhatsAppInlineText(message.text, isAgent)}
          </p>
        )}

        {/* Group Broadcast Delivery Summary */}
        {message.templateParams?.groupDelivery && (
          <div className="mt-1.5 space-y-1">
            {Array.isArray(message.templateParams.groupDelivery.members) &&
            message.templateParams.groupDelivery.members.length > 0 ? (
              <div className="p-2 rounded-lg bg-black/5 dark:bg-black/25 border border-black/10 dark:border-white/15 space-y-1 text-[10px]">
                <div className="font-bold flex items-center justify-between gap-2">
                  <span>
                    Group Delivery: {message.templateParams.groupDelivery.sentCount}/
                    {message.templateParams.groupDelivery.totalCount} active
                  </span>
                  {message.templateParams.groupDelivery.failedCount > 0 && (
                    <span className="text-amber-700 dark:text-amber-300">
                      {message.templateParams.groupDelivery.failedCount} failed
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  {message.templateParams.groupDelivery.members.map((gm) => (
                    <div
                      key={gm.waId || gm.phone}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{gm.name || gm.phone}</span>
                      {gm.status === 'failed' ? (
                        <span
                          className="text-rose-700 dark:text-rose-300 font-semibold whitespace-nowrap"
                          title={gm.errorMessage || 'Failed'}
                        >
                          ⚠ {gm.errorCode === '131047' ? '24h Closed (Use Template)' : gm.errorMessage || 'Failed'}
                        </span>
                      ) : gm.status === 'read' ? (
                        <span className="text-sky-600 dark:text-sky-300 font-semibold whitespace-nowrap">✓✓ Read</span>
                      ) : gm.status === 'delivered' ? (
                        <span className="text-emerald-700 dark:text-emerald-300 font-semibold whitespace-nowrap">✓✓ Delivered</span>
                      ) : (
                        <span className="opacity-75 whitespace-nowrap">✓ Sent</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              message.status !== 'failed' && (
                <p className="text-[10px] bg-black/5 dark:bg-black/20 px-2 py-0.5 rounded-md inline-block">
                  Group sent to {message.templateParams.groupDelivery.sentCount}/
                  {message.templateParams.groupDelivery.totalCount} members
                </p>
              )
            )}
          </div>
        )}

        {/* Delivery Error Notice if Failed */}
        {message.status === 'failed' && message.errorMessage && (
          <p className="mt-1 text-[10px] text-rose-800 dark:text-rose-200 bg-rose-100/90 dark:bg-rose-900/40 px-2 py-1 rounded-md">
            ⚠{' '}
            {message.errorMessage.includes('Re-engagement') || message.errorCode === '131047'
              ? '24h Customer Window closed — jin logon ne 24h me reply nahi kiya hai unhe Approved Template (🔖) se message bhejein.'
              : message.errorMessage}
          </p>
        )}

        {/* Timestamp and Delivery Ticks */}
        <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-slate-500 dark:text-slate-300/80">
          <span>{formatMessageTime(message.timestamp)}</span>
          {renderStatusTicks()}
        </div>
      </div>

      {/* Message Reactions Display */}
      {Object.keys(reactionGroups).length > 0 && (
        <div
          className={`flex items-center gap-1 -mt-2 z-10 bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 rounded-full px-2 py-0.5 shadow-sm text-xs ${
            isAgent ? 'mr-3' : 'ml-3'
          }`}
        >
          {Object.entries(reactionGroups).map(([emoji, meta]) => {
            const who = [meta.hasAgent ? 'You' : null, meta.hasCustomer ? 'Customer' : null]
              .filter(Boolean)
              .join(' & ');
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => onReact(message.id, emoji)}
                className={`leading-none hover:scale-110 transition-transform flex items-center gap-0.5 rounded-full px-1 cursor-pointer ${
                  meta.hasAgent ? 'bg-emerald-50 dark:bg-emerald-950/60' : ''
                }`}
                title={who ? `${who} reacted — Click to toggle` : 'Click to toggle reaction'}
              >
                <span>{emoji}</span>
                {meta.count > 1 && (
                  <span className="text-[10px] text-slate-500 font-bold">{meta.count}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxOpen && message.mediaUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="relative max-w-4xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <div className="absolute -top-10 right-0 flex items-center gap-2">
              <a
                href={message.mediaUrl}
                download={message.fileName || 'whatsapp-image'}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
                title="Download"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={message.mediaUrl}
              alt={message.fileName || 'Image Preview'}
              className="max-h-[85vh] max-w-full rounded-xl shadow-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
