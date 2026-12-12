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
  ExternalLink
} from 'lucide-react';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];

export default function MessageBubble({
  message,
  onReply,
  onCopy,
  onForward,
  onDelete,
  onReact
}) {
  const [showActions, setShowActions] = useState(false);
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
          className="inline-flex items-center gap-0.5 text-rose-300 ml-1"
          title={message.errorMessage || 'Failed to deliver via WhatsApp API'}
        >
          <AlertCircle className="w-3.5 h-3.5 inline" />
        </span>
      );
    }
    if (message.status === 'read') {
      return <CheckCheck className="w-3.5 h-3.5 text-sky-300 inline ml-1" />;
    }
    if (message.status === 'delivered') {
      return <CheckCheck className="w-3.5 h-3.5 text-emerald-100/80 inline ml-1" />;
    }
    return <Check className="w-3.5 h-3.5 text-emerald-100/80 inline ml-1" />;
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

  return (
    <div
      className={`group relative flex flex-col mb-3 ${
        isAgent ? 'items-end' : 'items-start'
      }`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => {
        setShowActions(false);
        setShowEmojiPicker(false);
      }}
    >
      {/* Floating Hover Action Menu */}
      {showActions && (
        <div
          className={`absolute -top-7 z-20 flex items-center gap-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full px-2 py-1 shadow-lg animate-in fade-in zoom-in-95 duration-150 ${
            isAgent ? 'right-2' : 'left-2'
          }`}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              title="React"
              className="p-1 rounded-full text-slate-500 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>

            {showEmojiPicker && (
              <div className="absolute bottom-8 left-0 z-30 flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full p-1.5 shadow-xl">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onReact(message.id, emoji);
                      setShowEmojiPicker(false);
                    }}
                    className="hover:scale-125 transition-transform p-1 text-sm leading-none"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onReply(message)}
            title="Reply"
            className="p-1 rounded-full text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onCopy(message.text || message.fileName)}
            title="Copy Text"
            className="p-1 rounded-full text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onForward(message)}
            title="Forward"
            className="p-1 rounded-full text-slate-500 hover:text-purple-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <Forward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(message.id)}
            title="Delete"
            className="p-1 rounded-full text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Bubble Container */}
      <div
        className={`relative max-w-sm sm:max-w-md md:max-w-lg rounded-2xl px-3.5 py-2.5 shadow-sm text-xs sm:text-sm ${
          isAgent
            ? 'bg-emerald-600 text-white rounded-tr-xs'
            : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/80 rounded-tl-xs'
        }`}
      >
        {message.isForwarded && (
          <div className="flex items-center gap-1 text-[11px] opacity-80 italic mb-1">
            <Forward className="w-3 h-3" />
            <span>Forwarded</span>
          </div>
        )}

        {isAgent && message.senderName && (
          <div className="flex items-center gap-1.5 mb-0.5">
            <p className="text-[10px] font-bold text-emerald-100/90">
              {message.senderName}
            </p>
            {(message.templateParams?.isBot || message.senderName === 'AI WhatsApp Bot') && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-indigo-500/80 text-white border border-white/25">
                AI Bot
              </span>
            )}
          </div>
        )}

        {message.replyTo && (
          <div
            className={`mb-2 p-2 rounded-lg border-l-3 text-xs ${
              isAgent
                ? 'bg-emerald-700/60 border-white text-white/90'
                : 'bg-slate-100 dark:bg-slate-700/50 border-emerald-500 text-slate-600 dark:text-slate-300'
            }`}
          >
            <p className="font-bold text-[11px] opacity-90">
              {message.replyTo.sender === 'agent' ? 'You' : 'Customer'}
            </p>
            <p className="truncate line-clamp-1 opacity-80 text-[11px]">
              {message.replyTo.text || `[${message.replyTo.mediaType || 'Attachment'}]`}
            </p>
          </div>
        )}

        {/* Image Attachment */}
        {message.mediaType === 'image' && message.mediaUrl && (
          <div className="mb-2 overflow-hidden rounded-xl relative group/img">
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
          <div className="mb-2 overflow-hidden rounded-xl bg-black/90">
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
            className={`mb-2 p-2.5 rounded-xl flex items-center justify-between gap-3 ${
              isAgent ? 'bg-emerald-700/60' : 'bg-slate-100 dark:bg-slate-700/60'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`p-2 rounded-lg ${
                  isAgent ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-300'
                }`}
              >
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{message.fileName || 'Document'}</p>
                <p className="text-[10px] opacity-80">{message.fileSize || 'File'}</p>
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
            className={`mb-2 p-2.5 rounded-xl flex items-center gap-3 min-w-[210px] ${
              isAgent ? 'bg-emerald-700/60' : 'bg-slate-100 dark:bg-slate-700/60'
            }`}
          >
            {message.mediaUrl && <audio ref={audioRef} src={message.mediaUrl} preload="metadata" />}
            <button
              type="button"
              onClick={toggleAudioPlay}
              className={`p-2 rounded-full flex-shrink-0 ${
                isAgent ? 'bg-white text-emerald-700' : 'bg-emerald-600 text-white'
              }`}
            >
              {isPlayingAudio ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <div className="flex-1 space-y-1">
              <div className="flex items-center gap-0.5 h-4">
                {[40, 70, 30, 90, 60, 100, 45, 80, 20, 65, 85, 35, 75, 50, 95].map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`w-1 rounded-full ${
                      isAgent ? 'bg-white/70' : 'bg-emerald-500'
                    } ${isPlayingAudio ? 'animate-pulse' : ''}`}
                  />
                ))}
              </div>
              <p className="text-[10px] opacity-80">
                Voice Note {audioDuration ? `• ${audioDuration}` : message.fileSize ? `• ${message.fileSize}` : ''}
              </p>
            </div>
          </div>
        )}

        {/* Text Message Content */}
        {message.text && (
          <p className="whitespace-pre-wrap break-words leading-relaxed select-text">
            {message.text}
          </p>
        )}

        {/* Group Broadcast Delivery Summary */}
        {message.templateParams?.groupDelivery && (
          <div className="mt-1.5 space-y-1">
            {Array.isArray(message.templateParams.groupDelivery.members) &&
            message.templateParams.groupDelivery.members.length > 0 ? (
              <div className="p-2 rounded-lg bg-emerald-700/45 border border-white/15 space-y-1 text-[10px]">
                <div className="font-bold text-emerald-100 flex items-center justify-between gap-2">
                  <span>
                    Group Delivery: {message.templateParams.groupDelivery.sentCount}/
                    {message.templateParams.groupDelivery.totalCount} active
                  </span>
                  {message.templateParams.groupDelivery.failedCount > 0 && (
                    <span className="text-amber-200">
                      {message.templateParams.groupDelivery.failedCount} failed
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  {message.templateParams.groupDelivery.members.map((gm) => (
                    <div
                      key={gm.waId || gm.phone}
                      className="flex items-center justify-between gap-2 text-emerald-50/90"
                    >
                      <span className="truncate">{gm.name || gm.phone}</span>
                      {gm.status === 'failed' ? (
                        <span
                          className="text-rose-200 font-semibold whitespace-nowrap"
                          title={gm.errorMessage || 'Failed'}
                        >
                          ⚠ {gm.errorCode === '131047' ? '24h Closed (Use Template)' : gm.errorMessage || 'Failed'}
                        </span>
                      ) : gm.status === 'read' ? (
                        <span className="text-sky-200 font-semibold whitespace-nowrap">✓✓ Read</span>
                      ) : gm.status === 'delivered' ? (
                        <span className="text-emerald-100 font-semibold whitespace-nowrap">✓✓ Delivered</span>
                      ) : (
                        <span className="text-emerald-100/80 whitespace-nowrap">✓ Sent</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              message.status !== 'failed' && (
                <p className="text-[10px] text-emerald-100/90 bg-emerald-700/50 px-2 py-0.5 rounded-md inline-block">
                  Group sent to {message.templateParams.groupDelivery.sentCount}/
                  {message.templateParams.groupDelivery.totalCount} members
                </p>
              )
            )}
          </div>
        )}

        {/* Delivery Error Notice if Failed */}
        {message.status === 'failed' && message.errorMessage && (
          <p className="mt-1 text-[10px] text-rose-200 bg-rose-900/40 px-2 py-1 rounded-md">
            ⚠{' '}
            {message.errorMessage.includes('Re-engagement') || message.errorCode === '131047'
              ? '24h Customer Window closed — jin logon ne 24h me reply nahi kiya hai unhe Approved Template (🔖) se message bhejein.'
              : message.errorMessage}
          </p>
        )}

        {/* Timestamp and Delivery Ticks */}
        <div
          className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
            isAgent ? 'text-emerald-100/80' : 'text-slate-400 dark:text-slate-400'
          }`}
        >
          <span>{formatMessageTime(message.timestamp)}</span>
          {renderStatusTicks()}
        </div>
      </div>

      {/* Message Reactions Display */}
      {Object.keys(reactionGroups).length > 0 && (
        <div
          className={`flex items-center gap-1 -mt-2 z-10 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full px-2 py-0.5 shadow-sm text-xs ${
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
                className={`leading-none hover:scale-110 transition-transform flex items-center gap-0.5 rounded-full px-1 ${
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
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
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
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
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
