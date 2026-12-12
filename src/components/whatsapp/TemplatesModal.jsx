import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Bookmark,
  Search,
  Send,
  RefreshCw,
  Image as ImageIcon,
  ArrowLeft,
  Upload,
  ExternalLink,
  CheckCircle2
} from 'lucide-react';
import {
  getWhatsAppTemplates,
  syncWhatsAppTemplatesFromMeta,
  uploadWhatsAppMedia
} from '../../services/whatsappStorageService';

function extractOrderedPlaceholders(text = '') {
  const matches = [...String(text || '').matchAll(/\{\{(\d+)\}\}/g)];
  const indices = [...new Set(matches.map((m) => Number(m[1])))].sort((a, b) => a - b);
  return indices;
}

export default function TemplatesModal({ isOpen, onClose, onSelectTemplate, customer = null }) {
  const [templates, setTemplates] = useState([]);
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [selectedTpl, setSelectedTpl] = useState(null);
  const [headerMediaUrl, setHeaderMediaUrl] = useState('');
  const [bodyValues, setBodyValues] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const loadAndSync = async () => {
    const cached = getWhatsAppTemplates().filter(
      (t) => !['TPL-001', 'TPL-002', 'TPL-003', 'TPL-004', 'TPL-005'].includes(t.templateCode)
    );
    setTemplates(cached);
    setSyncing(true);
    try {
      const synced = await syncWhatsAppTemplatesFromMeta();
      if (Array.isArray(synced)) {
        setTemplates(synced);
      }
    } catch {
      // Keep cached templates if offline
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSelectedTpl(null);
      loadAndSync();
    }
  }, [isOpen]);

  const filtered = useMemo(() => {
    return templates.filter((t) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        t.name?.toLowerCase().includes(q) ||
        t.text?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q)
      );
    });
  }, [templates, search]);

  if (!isOpen) return null;

  const isMediaHeader = (tpl) =>
    tpl?.headerType === 'IMAGE' || tpl?.headerType === 'VIDEO' || tpl?.headerType === 'DOCUMENT';

  const handleChooseTemplate = (tpl) => {
    const placeholders = extractOrderedPlaceholders(tpl.text);
    if (placeholders.length === 0 && !isMediaHeader(tpl)) {
      const fullPreview = [tpl.headerType === 'TEXT' ? tpl.headerText : '', tpl.text]
        .filter(Boolean)
        .join('\n\n');
      onSelectTemplate(fullPreview, tpl, null);
      onClose();
      return;
    }

    const initialVars = placeholders.map((num, idx) => {
      if (idx === 0) {
        return customer?.isGroup ? '{{member_name}}' : customer?.name || tpl.exampleVars?.[0] || 'Customer';
      }
      return tpl.exampleVars?.[num - 1] || '';
    });

    setHeaderMediaUrl(isMediaHeader(tpl) ? tpl.headerText || '' : '');
    setBodyValues(initialVars);
    setSelectedTpl(tpl);
  };

  const handleUploadHeaderMedia = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const res = await uploadWhatsAppMedia(file, customer?.id || 'templates');
      if (res?.publicUrl) setHeaderMediaUrl(res.publicUrl);
    } catch (err) {
      alert(err.message || 'Upload failed.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const renderPreviewText = (tpl, values) => {
    let text = tpl?.text || '';
    const placeholders = extractOrderedPlaceholders(text);
    placeholders.forEach((num, idx) => {
      const val = values[idx] || `{{${num}}}`;
      text = text.replaceAll(`{{${num}}}`, val);
    });
    return text;
  };

  const handleConfirmSend = (e) => {
    e.preventDefault();
    if (!selectedTpl) return;
    const formattedBody = renderPreviewText(selectedTpl, bodyValues);
    const fullText = [
      selectedTpl.headerType === 'TEXT' ? selectedTpl.headerText : '',
      formattedBody
    ]
      .filter(Boolean)
      .join('\n\n');

    onSelectTemplate(fullText, selectedTpl, {
      headerType: selectedTpl.headerType || 'NONE',
      headerMediaUrl: headerMediaUrl.trim(),
      bodyValues
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {selectedTpl ? (
              <button
                type="button"
                onClick={() => setSelectedTpl(null)}
                className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-slate-200"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="p-2 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 rounded-xl">
                <Bookmark className="w-4 h-4" />
              </div>
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {selectedTpl ? `Configure: ${selectedTpl.name}` : 'Meta Approved WhatsApp Templates'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {selectedTpl
                  ? `Language: ${selectedTpl.language} • Category: ${selectedTpl.metaCategory || selectedTpl.category}`
                  : 'Fetched live from your Meta WhatsApp Business Account'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {!selectedTpl && (
              <button
                type="button"
                onClick={loadAndSync}
                disabled={syncing}
                className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg"
                title="Sync Templates from Meta"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {selectedTpl ? (
          <form onSubmit={handleConfirmSend} className="p-5 overflow-y-auto space-y-4 text-xs">
            {isMediaHeader(selectedTpl) && (
              <div className="space-y-1.5">
                <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px]">
                  {selectedTpl.headerType} Header Media URL *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    required
                    value={headerMediaUrl}
                    onChange={(e) => setHeaderMediaUrl(e.target.value)}
                    placeholder="https://... public image/media URL"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                  <label className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingMedia ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*,video/*,.pdf"
                      className="hidden"
                      onChange={handleUploadHeaderMedia}
                    />
                  </label>
                </div>
              </div>
            )}

            {extractOrderedPlaceholders(selectedTpl.text).length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px]">
                    Template Variables
                  </span>
                  {customer?.isGroup && (
                    <span className="text-[10px] text-teal-600 dark:text-teal-400 font-semibold">
                      Tip: &#123;&#123;member_name&#125;&#125; auto-fills each member&apos;s name!
                    </span>
                  )}
                </div>
                {extractOrderedPlaceholders(selectedTpl.text).map((num, idx) => (
                  <div key={num}>
                    <label className="block text-[10px] font-mono font-bold text-slate-500 mb-1">
                      Parameter &#123;&#123;{num}&#125;&#125;
                    </label>
                    <input
                      type="text"
                      required
                      value={bodyValues[idx] || ''}
                      onChange={(e) => {
                        const next = [...bodyValues];
                        next[idx] = e.target.value;
                        setBodyValues(next);
                      }}
                      placeholder={`Value for {{${num}}}`}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
              <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                WhatsApp Preview
              </span>
              {selectedTpl.headerType === 'IMAGE' && headerMediaUrl && (
                <img
                  src={headerMediaUrl}
                  alt="Header preview"
                  className="w-full max-h-36 object-cover rounded-lg border border-emerald-200 dark:border-emerald-800"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              {selectedTpl.headerType === 'TEXT' && selectedTpl.headerText && (
                <p className="font-extrabold text-slate-900 dark:text-white">{selectedTpl.headerText}</p>
              )}
              <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-200 leading-relaxed">
                {renderPreviewText(selectedTpl, bodyValues)}
              </p>
              {selectedTpl.footerText && (
                <p className="text-[10px] text-slate-400 italic">{selectedTpl.footerText}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedTpl(null)}
                className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-medium"
              >
                Back
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{customer?.isGroup ? 'Broadcast Template' : 'Send Template'}</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Search */}
            <div className="p-3 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Meta templates..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100 dark:bg-slate-800 rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Templates List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 p-3 space-y-2">
              {filtered.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                  <p>{syncing ? 'Fetching approved templates from Meta...' : 'No Meta templates found.'}</p>
                  {!syncing && (
                    <button
                      type="button"
                      onClick={loadAndSync}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Sync from Meta
                    </button>
                  )}
                </div>
              ) : (
                filtered.map((tpl) => {
                  const isApproved = (tpl.approvalStatus || 'APPROVED') === 'APPROVED';
                  return (
                    <div
                      key={tpl.id || tpl.templateCode}
                      className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 bg-slate-50/50 dark:bg-slate-800/30 transition-all space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-slate-900 dark:text-white">
                            {tpl.name}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                            {tpl.metaCategory || tpl.category} • {tpl.language}
                          </span>
                          {tpl.headerType && tpl.headerType !== 'NONE' && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold inline-flex items-center gap-0.5">
                              <ImageIcon className="w-2.5 h-2.5" /> {tpl.headerType}
                            </span>
                          )}
                          {isApproved && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-2.5 h-2.5" /> APPROVED
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleChooseTemplate(tpl)}
                          disabled={!isApproved}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs flex items-center gap-1 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                        >
                          <span>Use Template</span>
                        </button>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 max-h-32 overflow-y-auto">
                        {tpl.text}
                      </p>

                      {Array.isArray(tpl.buttons) && tpl.buttons.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {tpl.buttons.map((b, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded"
                            >
                              <ExternalLink className="w-2.5 h-2.5" /> {b.text}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
