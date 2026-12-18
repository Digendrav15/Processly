import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Phone,
  Image as ImageIcon,
  Video,
  FileText,
  Mic,
  Link2,
  Users,
  Plus,
  Trash2,
  Camera,
  Pencil,
  Check,
  Download,
  ExternalLink,
  Lock,
  Unlock,
  ShieldCheck,
  UserPlus
} from 'lucide-react';
import {
  buildDefaultAvatar,
  updateWhatsAppContactProfile,
  addContactToWhatsAppGroup,
  removeContactFromWhatsAppGroup,
  normalizePhoneToWaId
} from '../../services/whatsappStorageService';

function extractUrls(text = '') {
  if (!text) return [];
  const matches = String(text).match(/https?:\/\/[^\s]+/gi);
  return Array.isArray(matches) ? matches : [];
}

export default function CustomerInfoSidebar({
  chat,
  allChats = [],
  isOpen,
  onClose,
  onToggleStatus,
  onSelectChat,
  onOpenCreateGroup
}) {
  const [senderFilter, setSenderFilter] = useState('received'); // 'received' | 'all' | 'sent'
  const [mediaTab, setMediaTab] = useState('images'); // 'images' | 'videos' | 'docs' | 'audio' | 'links'
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftAbout, setDraftAbout] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [selectedGroupToAdd, setSelectedGroupToAdd] = useState('');
  const [selectedMemberToAdd, setSelectedMemberToAdd] = useState('');
  const avatarInputRef = useRef(null);

  const messages = useMemo(() => (Array.isArray(chat?.messages) ? chat.messages : []), [chat]);

  // Compute received vs sent media counts and lists accurately
  const mediaStats = useMemo(() => {
    const bucket = {
      received: { images: [], videos: [], docs: [], audio: [], links: [] },
      sent: { images: [], videos: [], docs: [], audio: [], links: [] }
    };

    messages.forEach((m) => {
      const side = m.sender === 'customer' ? 'received' : 'sent';
      if (m.mediaType === 'image') {
        bucket[side].images.push(m);
      } else if (m.mediaType === 'video') {
        bucket[side].videos.push(m);
      } else if (m.mediaType === 'document') {
        bucket[side].docs.push(m);
      } else if (m.mediaType === 'audio') {
        bucket[side].audio.push(m);
      }

      const urls = extractUrls(m.text);
      urls.forEach((url, idx) => {
        bucket[side].links.push({
          id: `${m.id}-url-${idx}`,
          url,
          timestamp: m.timestamp,
          sender: m.sender
        });
      });
    });

    const combine = (key) => [...bucket.received[key], ...bucket.sent[key]];
    return {
      received: bucket.received,
      sent: bucket.sent,
      all: {
        images: combine('images'),
        videos: combine('videos'),
        docs: combine('docs'),
        audio: combine('audio'),
        links: combine('links')
      }
    };
  }, [messages]);

  const groupsList = useMemo(() => allChats.filter((c) => c.isGroup), [allChats]);
  const contactsList = useMemo(() => allChats.filter((c) => !c.isGroup), [allChats]);

  if (!isOpen || !chat) return null;

  const isClosed = chat.status === 'closed';
  const contactWaId = chat.waId || normalizePhoneToWaId(chat.phone);

  const contactGroups = groupsList.filter((g) =>
    (g.groupMembers || []).some((m) => (m.waId || normalizePhoneToWaId(m.phone)) === contactWaId)
  );
  const availableGroupsToJoin = groupsList.filter(
    (g) => !contactGroups.some((joined) => joined.id === g.id)
  );

  const currentMembers = Array.isArray(chat.groupMembers) ? chat.groupMembers : [];
  const availableContactsForGroup = contactsList.filter(
    (c) =>
      !currentMembers.some(
        (m) => (m.waId || normalizePhoneToWaId(m.phone)) === (c.waId || normalizePhoneToWaId(c.phone))
      )
  );

  const activeMediaSet = mediaStats[senderFilter] || mediaStats.all;
  const activeItems = activeMediaSet[mediaTab] || [];

  const startEditing = () => {
    setDraftName(chat.name || '');
    setDraftAbout(chat.isGroup ? chat.groupDescription || '' : chat.about || '');
    setEditingProfile(true);
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateWhatsAppContactProfile(chat.id, {
        name: draftName,
        about: draftAbout
      });
      setEditingProfile(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setAvatarFeedback('');
    try {
      await updateWhatsAppContactProfile(chat.id, { avatarFile: file });
      setAvatarFeedback('Profile photo updated & saved!');
      setTimeout(() => setAvatarFeedback(''), 3000);
    } catch (err) {
      setAvatarFeedback(err.message || 'Unable to update photo.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleAddContactToGroup = async () => {
    if (!selectedGroupToAdd) return;
    await addContactToWhatsAppGroup(selectedGroupToAdd, chat);
    setSelectedGroupToAdd('');
  };

  const handleAddMemberToThisGroup = async () => {
    if (!selectedMemberToAdd) return;
    const contact = contactsList.find((c) => c.id === selectedMemberToAdd);
    if (!contact) return;
    await addContactToWhatsAppGroup(chat.id, contact);
    setSelectedMemberToAdd('');
  };

  return (
    <div className="w-full sm:w-96 h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col flex-shrink-0 overflow-y-auto animate-in slide-in-from-right-4 duration-200">
      {/* Header */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs z-10">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-2">
          {chat.isGroup ? (
            <>
              <Users className="w-4 h-4 text-teal-600" />
              <span>Group Info</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>WhatsApp Contact Info</span>
            </>
          )}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          title="Close Info Panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-5 text-xs">
        {/* WhatsApp Profile Card */}
        <div className="text-center space-y-2.5">
          <div className="relative inline-block">
            <img
              src={chat.avatar || buildDefaultAvatar(chat.name)}
              alt={chat.name}
              onClick={() => setLightboxImage({ url: chat.avatar || buildDefaultAvatar(chat.name), title: chat.name })}
              className="w-22 h-22 rounded-full object-cover mx-auto border-2 border-emerald-500 shadow-md cursor-pointer hover:opacity-95"
              title="Click to view profile photo"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute bottom-0 right-0 p-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-md border-2 border-white dark:border-slate-900"
              title="Upload custom profile photo"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarUpload}
            />
          </div>

          {editingProfile ? (
            <div className="space-y-2 text-left bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Display Name"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
              />
              <input
                type="text"
                value={draftAbout}
                onChange={(e) => setDraftAbout(e.target.value)}
                placeholder={chat.isGroup ? 'Group Description...' : 'About / Status Note...'}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="px-2.5 py-1 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={savingProfile}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1"
                >
                  <Check className="w-3 h-3" /> Save
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-1.5">
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {chat.name}
                </h2>
                <button
                  type="button"
                  onClick={startEditing}
                  className="p-1 text-slate-400 hover:text-emerald-600 rounded-md"
                  title="Edit Name / About"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>

              {(chat.isGroup ? chat.groupDescription : chat.about) && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                  {chat.isGroup ? chat.groupDescription : chat.about}
                </p>
              )}

              {!chat.isGroup && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono font-semibold text-xs border border-emerald-200 dark:border-emerald-800/60">
                  <Phone className="w-3.5 h-3.5" />
                  <span>{chat.phone}</span>
                </div>
              )}

              {chat.isGroup && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 font-semibold text-xs border border-teal-200 dark:border-teal-800/60">
                  <Users className="w-3.5 h-3.5" />
                  <span>Group • {currentMembers.length} Members</span>
                </span>
              )}
            </div>
          )}

          {!chat.isGroup && (
            <div className="space-y-1 px-2">
              <p className="text-[10px] text-slate-400 leading-relaxed">
                Meta Cloud API privacy rule ki wajah se kisi bhi customer ki personal WhatsApp DP API se nahi milti — aap camera icon se custom photo upload kar sakte hain.
              </p>
              {avatarFeedback && (
                <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {avatarFeedback}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Clean Quick Actions */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onToggleStatus(chat.id)}
            className={`px-3 py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors ${
              isClosed
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isClosed ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{isClosed ? 'Reopen Chat' : 'Close Chat'}</span>
          </button>

          {!chat.isGroup ? (
            <a
              href={`https://wa.me/${contactWaId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open WhatsApp</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={startEditing}
              className="px-3 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Group</span>
            </button>
          )}
        </div>

        {/* Media, Videos, Docs Summary (Customer Received vs All) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Media, Videos & Docs
            </span>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              Total: {mediaStats.all.images.length + mediaStats.all.videos.length + mediaStats.all.docs.length}
            </span>
          </div>

          {/* Explicit Customer-Sent Counts Highlight */}
          {!chat.isGroup && (
            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 space-y-1.5">
              <p className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-300">
                Samne Wale Ne Bheja (Received from Contact)
              </p>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setSenderFilter('received');
                    setMediaTab('images');
                  }}
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 hover:border-emerald-400"
                >
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {mediaStats.received.images.length}
                  </p>
                  <p className="text-[9px] font-bold text-slate-500">Images</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSenderFilter('received');
                    setMediaTab('videos');
                  }}
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 hover:border-emerald-400"
                >
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {mediaStats.received.videos.length}
                  </p>
                  <p className="text-[9px] font-bold text-slate-500">Videos</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSenderFilter('received');
                    setMediaTab('docs');
                  }}
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 hover:border-emerald-400"
                >
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {mediaStats.received.docs.length}
                  </p>
                  <p className="text-[9px] font-bold text-slate-500">Docs</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSenderFilter('received');
                    setMediaTab('audio');
                  }}
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 hover:border-emerald-400"
                >
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {mediaStats.received.audio.length}
                  </p>
                  <p className="text-[9px] font-bold text-slate-500">Audio</p>
                </button>
              </div>
            </div>
          )}

          {/* Filter by Received / All / Sent */}
          {!chat.isGroup && (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[10px] font-bold">
              {[
                { id: 'received', label: 'Received' },
                { id: 'all', label: 'All' },
                { id: 'sent', label: 'Sent by You' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSenderFilter(opt.id)}
                  className={`flex-1 py-1 rounded-lg transition-colors ${
                    senderFilter === opt.id
                      ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Media Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none text-[10px] font-bold">
            {[
              { id: 'images', label: 'Images', icon: ImageIcon, count: activeMediaSet.images.length },
              { id: 'videos', label: 'Videos', icon: Video, count: activeMediaSet.videos.length },
              { id: 'docs', label: 'Docs', icon: FileText, count: activeMediaSet.docs.length },
              { id: 'audio', label: 'Audio', icon: Mic, count: activeMediaSet.audio.length },
              { id: 'links', label: 'Links', icon: Link2, count: activeMediaSet.links.length }
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMediaTab(t.id)}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 whitespace-nowrap transition-colors ${
                    mediaTab === t.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>
                    {t.label} ({t.count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Gallery Content */}
          {activeItems.length === 0 ? (
            <p className="text-[11px] text-slate-400 text-center py-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
              No {mediaTab} found in this filter.
            </p>
          ) : mediaTab === 'images' ? (
            <div className="grid grid-cols-3 gap-1.5 max-h-52 overflow-y-auto">
              {activeItems.map((img) =>
                img.mediaUrl ? (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setLightboxImage({ url: img.mediaUrl, title: img.fileName || 'Photo' })}
                    className="aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 relative group"
                  >
                    <img
                      src={img.mediaUrl}
                      alt={img.fileName || 'Shared'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </button>
                ) : (
                  <div
                    key={img.id}
                    className="aspect-square rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center p-1 text-center text-[9px] text-slate-400"
                    title="Create public WhatsApp_Media bucket in Supabase Storage to load media"
                  >
                    <ImageIcon className="w-4 h-4 mb-0.5" />
                    <span>No preview</span>
                  </div>
                )
              )}
            </div>
          ) : mediaTab === 'videos' ? (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {activeItems.map((vid) => (
                <div
                  key={vid.id}
                  className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black"
                >
                  {vid.mediaUrl ? (
                    <video src={vid.mediaUrl} controls preload="metadata" className="w-full max-h-40" />
                  ) : (
                    <div className="p-4 text-center text-[10px] text-slate-300">
                      Video preview unavailable (create public WhatsApp_Media bucket in Supabase Storage)
                    </div>
                  )}
                  <div className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-[10px] text-slate-500">
                    <span className="truncate">{vid.fileName || 'Video'}</span>
                    <span>{new Date(vid.timestamp).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : mediaTab === 'docs' ? (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {activeItems.map((doc) => (
                <div
                  key={doc.id}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-blue-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {doc.fileName || 'Document'}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {doc.fileSize || 'File'} • {new Date(doc.timestamp).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  {doc.mediaUrl && (
                    <a
                      href={doc.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={doc.fileName || 'document'}
                      className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : mediaTab === 'audio' ? (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {activeItems.map((aud) => (
                <div
                  key={aud.id}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-1"
                >
                  {aud.mediaUrl ? (
                    <audio src={aud.mediaUrl} controls preload="metadata" className="w-full h-8" />
                  ) : (
                    <p className="text-[11px] text-slate-400">Voice note URL unavailable</p>
                  )}
                  <p className="text-[10px] text-slate-400 text-right">
                    {new Date(aud.timestamp).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {activeItems.map((lk) => (
                <a
                  key={lk.id}
                  href={lk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2 hover:border-emerald-400"
                >
                  <span className="truncate text-blue-600 dark:text-blue-400 font-medium">
                    {lk.url}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Groups Section */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          {chat.isGroup ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-teal-600" />
                  Group Members ({currentMembers.length})
                </span>
              </div>

              {/* Add member into this group */}
              {availableContactsForGroup.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedMemberToAdd}
                    onChange={(e) => setSelectedMemberToAdd(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px]"
                  >
                    <option value="">+ Select contact to add...</option>
                    {availableContactsForGroup.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddMemberToThisGroup}
                    disabled={!selectedMemberToAdd}
                    className="px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              )}

              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {currentMembers.map((member) => (
                  <div
                    key={member.waId}
                    className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => member.chatId && onSelectChat && onSelectChat(member.chatId)}
                      className="flex items-center gap-2 min-w-0 text-left hover:opacity-80"
                    >
                      <img
                        src={member.avatar || buildDefaultAvatar(member.name)}
                        alt={member.name}
                        className="w-7 h-7 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                          {member.name}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400 truncate">
                          {member.phone}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeContactFromWhatsAppGroup(chat.id, member.waId)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-md"
                      title="Remove from group"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-teal-600" />
                  Groups ({contactGroups.length})
                </span>
                {onOpenCreateGroup && (
                  <button
                    type="button"
                    onClick={() => onOpenCreateGroup([chat.id])}
                    className="text-[11px] font-bold text-teal-600 hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> New Group
                  </button>
                )}
              </div>

              {availableGroupsToJoin.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedGroupToAdd}
                    onChange={(e) => setSelectedGroupToAdd(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px]"
                  >
                    <option value="">+ Add to existing group...</option>
                    {availableGroupsToJoin.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.groupMembers?.length || 0} members)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddContactToGroup}
                    disabled={!selectedGroupToAdd}
                    className="px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50 flex items-center gap-1"
                  >
                    <UserPlus className="w-3 h-3" /> Add
                  </button>
                </div>
              )}

              {contactGroups.length === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                  Not in any WhatsApp group yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {contactGroups.map((grp) => (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => onSelectChat && onSelectChat(grp.id)}
                      className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2 hover:border-teal-400 text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={grp.avatar || buildDefaultAvatar(grp.name)}
                          alt={grp.name}
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {grp.name}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {grp.groupMembers?.length || 0} members
                          </p>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Image / Avatar Fullscreen Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-3xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <div className="absolute -top-10 right-0 flex items-center gap-2">
              <a
                href={lightboxImage.url}
                download={lightboxImage.title || 'whatsapp-media'}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
                title="Download"
              >
                <Download className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title || 'Preview'}
              className="max-h-[85vh] max-w-full rounded-xl shadow-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
