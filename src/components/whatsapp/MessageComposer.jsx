import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Smile,
  Paperclip,
  Image as ImageIcon,
  FileText,
  Mic,
  X,
  Sparkles,
  Bookmark,
  Reply,
  Video,
  Loader2,
  Search
} from 'lucide-react';
import { uploadWhatsAppMedia } from '../../services/whatsappStorageService';

const EMOJI_CATEGORIES = {
  'Frequently Used': ['👍', '🙏', '❤️', '😊', '🔥', '🎉', '✅', '💼', '👌', '🤝', '💯', '🚀'],
  'Smileys & Emotions': [
    '😀', '😃', '😄', '😁', '😅', '😂', '🤣', '🙂', '😉', '😍', '🥰', '😘',
    '🤔', '😎', '🤩', '🥳', '😇', '🤗', '😔', '😢', '😡', '🤯', '😴', '🤒'
  ],
  'Gestures & People': [
    '👋', '🤚', '✋', '👌', '✌️', '🤞', '👍', '👎', '👏', '🙌', '🤝', '🙏',
    '💪', '✍️', '👀', '🗣️', '👤', '👥'
  ],
  'Business & ERP': [
    '📊', '📈', '📉', '📄', '📃', '📁', '💼', '📦', '🚚', '🏭', '🧾', '💰',
    '💳', '💵', '🏦', '🏢', '📑', '📌', '🗓️', '⏰', '🔔', '📞', '📧', '🛠️'
  ],
  'Symbols & Status': [
    '✅', '❌', '⚠️', '⚡', '⭐', '🌟', '💡', '🔒', '🔓', '🔑', '🎯', '📍',
    '🔴', '🟢', '🟡', '🔵', '➡️', '🔄'
  ]
};

export default function MessageComposer({
  chatId,
  onSendMessage,
  replyingTo,
  onCancelReply,
  onOpenTemplates
}) {
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiSearch, setEmojiSearch] = useState('');
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadError, setUploadError] = useState('');

  // File Upload State
  const [pendingAttachment, setPendingAttachment] = useState(null);
  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const textareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  useEffect(() => {
    let interval;
    if (isRecording) {
      interval = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isRecording]);

  const handleSend = async () => {
    if ((!inputText.trim() && !pendingAttachment) || uploadingMedia) return;
    setUploadError('');

    if (pendingAttachment) {
      let finalUrl = pendingAttachment.url;
      let finalSize = pendingAttachment.size;
      let finalMime = pendingAttachment.mimeType;

      if (pendingAttachment.rawFile) {
        setUploadingMedia(true);
        try {
          const uploaded = await uploadWhatsAppMedia(pendingAttachment.rawFile, chatId);
          finalUrl = uploaded.publicUrl;
          finalSize = uploaded.fileSize;
          finalMime = uploaded.mimeType;
        } catch (err) {
          setUploadError(err.message || 'File upload failed.');
          setUploadingMedia(false);
          return;
        } finally {
          setUploadingMedia(false);
        }
      }

      onSendMessage({
        text: inputText.trim(),
        mediaType: pendingAttachment.type,
        mediaUrl: finalUrl,
        fileName: pendingAttachment.name,
        fileSize: finalSize,
        mimeType: finalMime,
        replyTo: replyingTo
      });
      if (pendingAttachment.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
      }
      setPendingAttachment(null);
    } else {
      onSendMessage({
        text: inputText.trim(),
        mediaType: 'text',
        replyTo: replyingTo
      });
    }

    setInputText('');
    setShowEmojiPicker(false);
    setShowAttachmentMenu(false);
    if (onCancelReply) onCancelReply();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSelectEmoji = (emoji) => {
    const el = textareaRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = inputText.slice(0, start) + emoji + inputText.slice(end);
      setInputText(next);
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(start + emoji.length, start + emoji.length);
      }, 0);
    } else {
      setInputText((prev) => prev + emoji);
      el?.focus();
    }
  };

  const handleMediaPicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setUploadError('');
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const previewUrl = URL.createObjectURL(file);
    setPendingAttachment({
      type: isVideo ? 'video' : 'image',
      name: file.name,
      size: file.size < 1024 * 1024 ? `${(file.size / 1024).toFixed(1)} KB` : `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      mimeType: file.type,
      previewUrl,
      url: previewUrl,
      rawFile: file
    });
    setShowAttachmentMenu(false);
  };

  const handleDocPicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setUploadError('');
    if (!file) return;

    setPendingAttachment({
      type: 'document',
      name: file.name,
      size: file.size < 1024 * 1024 ? `${(file.size / 1024).toFixed(1)} KB` : `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      mimeType: file.type,
      url: null,
      rawFile: file
    });
    setShowAttachmentMenu(false);
  };

  const startVoiceRecording = async () => {
    setUploadError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setUploadError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch {
      setUploadError('Microphone permission denied. Allow mic access to record voice notes.');
    }
  };

  const cancelVoiceRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder) {
      recorder.stream?.getTracks().forEach((t) => t.stop());
      if (recorder.state !== 'inactive') recorder.stop();
      mediaRecorderRef.current = null;
    }
    audioChunksRef.current = [];
    setIsRecording(false);
  };

  const sendVoiceNote = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      setIsRecording(false);
      return;
    }

    recorder.onstop = async () => {
      recorder.stream?.getTracks().forEach((t) => t.stop());
      const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      audioChunksRef.current = [];
      mediaRecorderRef.current = null;
      setIsRecording(false);

      if (blob.size === 0) return;

      const file = new File([blob], `voice_note_${Date.now()}.webm`, {
        type: blob.type || 'audio/webm'
      });

      setUploadingMedia(true);
      try {
        const uploaded = await uploadWhatsAppMedia(file, chatId);
        onSendMessage({
          text: '',
          mediaType: 'audio',
          mediaUrl: uploaded.publicUrl,
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
          mimeType: uploaded.mimeType,
          replyTo: replyingTo
        });
        if (onCancelReply) onCancelReply();
      } catch (err) {
        setUploadError(err.message || 'Failed to upload voice note.');
      } finally {
        setUploadingMedia(false);
      }
    };

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };

  const filteredCategories = Object.entries(EMOJI_CATEGORIES).filter(([cat]) =>
    !emojiSearch.trim() ? true : cat.toLowerCase().includes(emojiSearch.toLowerCase())
  );

  return (
    <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 relative">
      {/* Hidden file inputs */}
      <input
        type="file"
        ref={imageInputRef}
        onChange={handleMediaPicked}
        accept="image/*,video/*"
        className="hidden"
      />
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleDocPicked}
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx,.zip"
        className="hidden"
      />

      {uploadError && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs flex items-center justify-between">
          <span>{uploadError}</span>
          <button type="button" onClick={() => setUploadError('')} className="ml-2 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Reply-to Preview Banner */}
      {replyingTo && (
        <div className="mb-2 px-3 py-2 bg-slate-100 dark:bg-slate-800/80 border-l-4 border-emerald-500 rounded-lg flex items-center justify-between animate-in slide-in-from-bottom-2 duration-150 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Reply className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Replying to {replyingTo.sender === 'agent' ? 'You' : 'Customer'}
              </span>
              <p className="truncate text-slate-500 dark:text-slate-400 text-[11px]">
                {replyingTo.text || `[${replyingTo.mediaType || 'Attachment'}]`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Attachment Preview Banner */}
      {pendingAttachment && (
        <div className="mb-2 p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl flex items-center justify-between text-xs animate-in slide-in-from-bottom-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {pendingAttachment.type === 'image' ? (
              <img
                src={pendingAttachment.previewUrl}
                alt="Upload preview"
                className="w-10 h-10 object-cover rounded-lg border border-emerald-300"
              />
            ) : pendingAttachment.type === 'video' ? (
              <div className="p-2 bg-indigo-600 text-white rounded-lg">
                <Video className="w-5 h-5" />
              </div>
            ) : (
              <div className="p-2 bg-emerald-600 text-white rounded-lg">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-slate-800 dark:text-slate-200 truncate">
                {pendingAttachment.name}
              </p>
              <p className="text-[11px] text-slate-500">
                {uploadingMedia ? 'Uploading to Supabase Storage...' : `${pendingAttachment.size} • Ready to send`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploadingMedia}
            onClick={() => setPendingAttachment(null)}
            className="p-1 text-slate-400 hover:text-rose-600 rounded-full disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Composer Controls Bar */}
      <div className="flex items-end gap-2">
        {/* Emoji Picker Button & Popup */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowEmojiPicker(!showEmojiPicker);
              setShowAttachmentMenu(false);
            }}
            className={`p-2.5 rounded-xl transition-colors ${
              showEmojiPicker
                ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Emoji Picker"
          >
            <Smile className="w-5 h-5" />
          </button>

          {showEmojiPicker && (
            <div className="absolute bottom-12 left-0 z-40 w-80 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 shadow-2xl animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-700">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Emojis 😊
                </span>
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(false)}
                  className="p-0.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={emojiSearch}
                  onChange={(e) => setEmojiSearch(e.target.value)}
                  placeholder="Filter category (Business, Smileys...)"
                  className="w-full pl-8 pr-2.5 py-1 text-[11px] rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none"
                />
              </div>

              <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
                {filteredCategories.map(([cat, emojis]) => (
                  <div key={cat}>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                      {cat}
                    </p>
                    <div className="grid grid-cols-6 gap-1">
                      {emojis.map((emoji) => (
                        <button
                          key={`${cat}-${emoji}`}
                          type="button"
                          onClick={() => handleSelectEmoji(emoji)}
                          className="w-9 h-9 flex items-center justify-center text-lg hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-transform hover:scale-120"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Attachment Options Button & Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowAttachmentMenu(!showAttachmentMenu);
              setShowEmojiPicker(false);
            }}
            className={`p-2.5 rounded-xl transition-colors ${
              showAttachmentMenu
                ? 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Attach Photo, Video, or Document"
          >
            <Paperclip className="w-5 h-5" />
          </button>

          {showAttachmentMenu && (
            <div className="absolute bottom-12 left-0 z-40 w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-2 shadow-2xl animate-in zoom-in-95 duration-150 space-y-1">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                <div className="p-1.5 bg-blue-100 text-blue-600 rounded-lg">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <span>Photos & Videos</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                <div className="p-1.5 bg-purple-100 text-purple-600 rounded-lg">
                  <FileText className="w-4 h-4" />
                </div>
                <span>Document (PDF/XLSX/DOC)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAttachmentMenu(false);
                  if (onOpenTemplates) onOpenTemplates();
                }}
                className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                <div className="p-1.5 bg-emerald-100 text-emerald-600 rounded-lg">
                  <Bookmark className="w-4 h-4" />
                </div>
                <span>Quick Templates 📋</span>
              </button>
            </div>
          )}
        </div>

        {/* Quick Canned Template shortcut button */}
        <button
          type="button"
          onClick={onOpenTemplates}
          className="hidden sm:flex p-2.5 text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
          title="Insert WhatsApp Template"
        >
          <Sparkles className="w-5 h-5" />
        </button>

        {/* Text Input or Voice Recording Indicator */}
        {isRecording ? (
          <div className="flex-1 flex items-center justify-between px-4 py-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
              <span className="font-semibold">Recording voice note...</span>
              <span className="font-mono font-bold">
                0:{recordingSeconds < 10 ? `0${recordingSeconds}` : recordingSeconds}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelVoiceRecording}
                className="text-xs text-slate-500 hover:text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={sendVoiceNote}
                className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold"
              >
                Send Voice
              </button>
            </div>
          </div>
        ) : (
          <textarea
            ref={textareaRef}
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message or press Enter to send..."
            className="flex-1 px-4 py-2.5 text-xs sm:text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white rounded-2xl border-none focus:ring-2 focus:ring-emerald-500 focus:outline-none resize-none max-h-32 placeholder:text-slate-400"
          />
        )}

        {/* Mic or Send Button */}
        {inputText.trim() || pendingAttachment ? (
          <button
            type="button"
            onClick={handleSend}
            disabled={uploadingMedia}
            className="p-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl shadow-md shadow-emerald-600/30 transition-all hover:scale-105 active:scale-95 flex-shrink-0 disabled:opacity-60"
            title="Send Message"
          >
            {uploadingMedia ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => (isRecording ? cancelVoiceRecording() : startVoiceRecording())}
            className={`p-3 rounded-2xl transition-all flex-shrink-0 ${
              isRecording
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-emerald-600'
            }`}
            title="Record Voice Note"
          >
            <Mic className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
