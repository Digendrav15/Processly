import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Smile,
  Paperclip,
  Image as ImageIcon,
  FileText,
  Mic,
  X,
  Bookmark,
  Reply,
  Video,
  Loader2,
  Search,
  Camera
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
  const cameraInputRef = useRef(null);
  const textareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  useEffect(() => {
    if (!isRecording) return undefined;
    const interval = setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isRecording]);

  // Auto-grow textarea like mobile WhatsApp
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputText]);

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
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (isDesktop && e.key === 'Enter' && !e.shiftKey) {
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
      size:
        file.size < 1024 * 1024
          ? `${(file.size / 1024).toFixed(1)} KB`
          : `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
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
      size:
        file.size < 1024 * 1024
          ? `${(file.size / 1024).toFixed(1)} KB`
          : `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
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
      setRecordingSeconds(0);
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
    setRecordingSeconds(0);
    setIsRecording(false);
  };

  const sendVoiceNote = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      setRecordingSeconds(0);
      setIsRecording(false);
      return;
    }

    recorder.onstop = async () => {
      recorder.stream?.getTracks().forEach((t) => t.stop());
      const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      audioChunksRef.current = [];
      mediaRecorderRef.current = null;
      setRecordingSeconds(0);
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

  const hasContent = Boolean(inputText.trim() || pendingAttachment);

  return (
    <div className="bg-[#f0f2f5] dark:bg-[#202c33] px-2.5 py-2 sm:px-4 sm:py-2.5 border-t border-slate-200/80 dark:border-slate-800 relative">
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
        ref={cameraInputRef}
        onChange={handleMediaPicked}
        accept="image/*"
        capture="environment"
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
        <div className="mb-2 px-3 py-2 bg-white dark:bg-[#2a3942] border-l-4 border-[#00a884] rounded-xl flex items-center justify-between animate-in slide-in-from-bottom-2 duration-150 text-xs shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <Reply className="w-4 h-4 text-[#00a884] flex-shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                Replying to {replyingTo.sender === 'agent' ? 'You' : 'Customer'}
              </span>
              <p className="truncate text-slate-500 dark:text-slate-300 text-[11px]">
                {replyingTo.text || `[${replyingTo.mediaType || 'Attachment'}]`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Attachment Preview Banner */}
      {pendingAttachment && (
        <div className="mb-2 p-2.5 bg-white dark:bg-[#2a3942] border border-emerald-200 dark:border-emerald-800/60 rounded-xl flex items-center justify-between text-xs animate-in slide-in-from-bottom-2 shadow-2xs">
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
              <div className="p-2 bg-[#00a884] text-white rounded-lg">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                {pendingAttachment.name}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                {uploadingMedia ? 'Uploading...' : `${pendingAttachment.size} • Ready to send`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploadingMedia}
            onClick={() => setPendingAttachment(null)}
            className="p-1 text-slate-400 hover:text-rose-600 rounded-full disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* WhatsApp Mobile Pill Composer Bar + Circular Mic / Send FAB */}
      <div className="flex items-end gap-2">
        {isRecording ? (
          <div className="flex-1 flex items-center justify-between px-4 py-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-full text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
              <span className="font-semibold">Recording...</span>
              <span className="font-mono font-bold">
                0:{recordingSeconds < 10 ? `0${recordingSeconds}` : recordingSeconds}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelVoiceRecording}
                className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={sendVoiceNote}
                className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-full font-bold cursor-pointer"
              >
                Send Voice
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-end bg-white dark:bg-[#2a3942] rounded-3xl px-1.5 py-1 shadow-2xs border border-slate-200/70 dark:border-slate-700/60 relative min-w-0">
            {/* Emoji Button */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowEmojiPicker(!showEmojiPicker);
                  setShowAttachmentMenu(false);
                }}
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  showEmojiPicker
                    ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/50'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-300'
                }`}
                title="Emoji Picker"
              >
                <Smile className="w-5 h-5" />
              </button>

              {showEmojiPicker && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowEmojiPicker(false)} />
                  <div className="fixed bottom-16 left-3 sm:absolute sm:bottom-12 sm:left-0 z-40 w-[min(22rem,calc(100vw-1.5rem))] bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 rounded-2xl p-3 shadow-2xl animate-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-700">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Emojis 😊
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker(false)}
                        className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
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

                    <div className="max-h-56 overflow-y-auto space-y-3 pr-1">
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
                                className="w-9 h-9 flex items-center justify-center text-lg hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-transform hover:scale-120 cursor-pointer"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Auto-growing Message Input */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message"
              className="flex-1 px-2 py-2 text-sm bg-transparent text-slate-900 dark:text-white border-none focus:outline-none resize-none max-h-32 leading-snug placeholder:text-slate-400 min-w-0"
            />

            {/* Inside-Pill Right Action Icons: Attach, Templates, Camera */}
            <div className="flex items-center shrink-0">
              {/* Attach Paperclip */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachmentMenu(!showAttachmentMenu);
                    setShowEmojiPicker(false);
                  }}
                  className={`p-2 rounded-full transition-colors cursor-pointer ${
                    showAttachmentMenu
                      ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/50'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-300'
                  }`}
                  title="Attach Photo, Camera, Video, Document or Template"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                {showAttachmentMenu && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setShowAttachmentMenu(false)} />
                    <div className="absolute bottom-12 right-0 z-40 w-56 bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 rounded-2xl p-2 shadow-2xl animate-in zoom-in-95 duration-150 space-y-1">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                      >
                        <div className="p-1.5 bg-blue-100 text-blue-600 rounded-lg">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                        <span>Gallery (Photos &amp; Videos)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                      >
                        <div className="p-1.5 bg-rose-100 text-rose-600 rounded-lg">
                          <Camera className="w-4 h-4" />
                        </div>
                        <span>Camera Photo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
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
                        className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                      >
                        <div className="p-1.5 bg-emerald-100 text-emerald-600 rounded-lg">
                          <Bookmark className="w-4 h-4" />
                        </div>
                        <span>Approved Templates</span>
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Direct Template Button (Accessible on Mobile & Desktop) */}
              {onOpenTemplates && (
                <button
                  type="button"
                  onClick={onOpenTemplates}
                  className="p-2 text-slate-500 hover:text-[#00a884] dark:text-slate-300 rounded-full transition-colors cursor-pointer"
                  title="Send Approved Template"
                >
                  <Bookmark className="w-5 h-5" />
                </button>
              )}

              {/* Quick Camera Shortcut (when input is empty, just like WhatsApp Mobile) */}
              {!hasContent && (
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-300 rounded-full transition-colors cursor-pointer"
                  title="Take / Upload Photo"
                >
                  <Camera className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Detached WhatsApp Circular Mic or Send Button */}
        {!isRecording && (
          hasContent ? (
            <button
              type="button"
              onClick={handleSend}
              disabled={uploadingMedia}
              className="w-11 h-11 bg-[#00a884] hover:bg-[#008f6f] text-white rounded-full shadow-md flex items-center justify-center transition-transform active:scale-95 flex-shrink-0 disabled:opacity-60 cursor-pointer"
              title="Send Message"
            >
              {uploadingMedia ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={startVoiceRecording}
              className="w-11 h-11 bg-[#00a884] hover:bg-[#008f6f] text-white rounded-full shadow-md flex items-center justify-center transition-transform active:scale-95 flex-shrink-0 cursor-pointer"
              title="Record Voice Note"
            >
              <Mic className="w-5 h-5" />
            </button>
          )
        )}
      </div>
    </div>
  );
}
