import React, { useState, useEffect } from 'react';
import {
  Bookmark,
  Plus,
  Search,
  CheckCircle2,
  Trash2,
  Edit,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  ExternalLink
} from 'lucide-react';
import {
  getWhatsAppTemplates,
  saveWhatsAppTemplate,
  deleteWhatsAppTemplate,
  syncWhatsAppTemplatesFromDB,
  syncWhatsAppTemplatesFromMeta
} from '../../services/whatsappStorageService';

export default function WhatsAppTemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [copiedId, setCopiedId] = useState('');
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [syncBanner, setSyncBanner] = useState({ type: '', message: '' });

  const [formData, setFormData] = useState({
    name: '',
    category: 'UTILITY',
    language: 'en',
    text: ''
  });

  const loadTemplates = () => {
    setTemplates(getWhatsAppTemplates().filter((t) => !['TPL-001', 'TPL-002', 'TPL-003', 'TPL-004', 'TPL-005'].includes(t.templateCode)));
  };

  const handleSyncMeta = async (silent = false) => {
    setSyncingMeta(true);
    if (!silent) setSyncBanner({ type: '', message: '' });
    try {
      const synced = await syncWhatsAppTemplatesFromMeta();
      if (Array.isArray(synced)) {
        setTemplates(synced);
        if (!silent) {
          setSyncBanner({
            type: 'success',
            message: `Meta WABA se ${synced.length} real WhatsApp templates sync ho gaye!`
          });
        }
      }
    } catch (err) {
      if (!silent) {
        setSyncBanner({
          type: 'error',
          message: err.message || 'Unable to sync templates from Meta.'
        });
      }
    } finally {
      setSyncingMeta(false);
    }
  };

  useEffect(() => {
    loadTemplates();
    syncWhatsAppTemplatesFromDB().then((synced) => {
      if (Array.isArray(synced)) loadTemplates();
    });
    handleSyncMeta(true);
    const handleUpdate = () => loadTemplates();
    window.addEventListener('whatsapp_storage_update', handleUpdate);
    return () => window.removeEventListener('whatsapp_storage_update', handleUpdate);
  }, []);

  const handleOpenModal = (tpl = null) => {
    if (tpl) {
      setEditingTemplate(tpl);
      setFormData({
        name: tpl.name,
        category: tpl.category,
        language: tpl.language || 'en_IN',
        text: tpl.text
      });
    } else {
      setEditingTemplate(null);
      setFormData({
        name: '',
        category: 'Sales',
        language: 'en_IN',
        text: 'Dear {{customer_name}}, ...'
      });
    }
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.text.trim()) return;

    await saveWhatsAppTemplate({
      id: editingTemplate?.id,
      templateCode: editingTemplate?.templateCode,
      ...formData
    });

    setShowModal(false);
    loadTemplates();
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this message template?')) {
      await deleteWhatsAppTemplate(id);
      loadTemplates();
    }
  };

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 2000);
  };

  const filtered = templates.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return t.name.toLowerCase().includes(q) || t.text.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-md shadow-emerald-500/20">
              <Bookmark className="w-5 h-5" />
            </div>
            WhatsApp Message Templates & Canned Responses
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Standardized customer notifications, order tracking links, payment reminders, and quotation templates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSyncMeta(false)}
            disabled={syncingMeta}
            className="px-4 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncingMeta ? 'animate-spin' : ''}`} />
            <span>{syncingMeta ? 'Syncing Meta...' : 'Sync from Meta WABA'}</span>
          </button>

          <button
            onClick={() => handleOpenModal()}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md shadow-emerald-500/20 flex items-center gap-2 transition-all hover:scale-[1.02]"
          >
            <Plus className="w-4 h-4" />
            Create New Template
          </button>
        </div>
      </div>

      {syncBanner.message && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
            syncBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
          }`}
        >
          {syncBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{syncBanner.message}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by title, keywords or category..."
            className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((tpl) => (
          <div
            key={tpl.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-center justify-between mb-2 gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    {tpl.metaTemplateId ? 'META WABA' : tpl.templateCode || tpl.id}
                  </span>
                  {tpl.headerType && tpl.headerType !== 'NONE' && (
                    <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                      {tpl.headerType} HEADER
                    </span>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                    tpl.approvalStatus === 'APPROVED'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : tpl.approvalStatus === 'REJECTED'
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" /> {tpl.approvalStatus || 'APPROVED'}
                </span>
              </div>

              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                {tpl.name}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Category: <strong>{tpl.metaCategory || tpl.category}</strong> • Lang: {tpl.language}
              </p>

              {/* Header Image / Text Preview */}
              {tpl.headerType === 'IMAGE' && tpl.headerText && (
                <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 max-h-36 flex items-center justify-center">
                  <img
                    src={tpl.headerText}
                    alt={tpl.name}
                    className="w-full h-32 object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                </div>
              )}
              {tpl.headerType === 'TEXT' && tpl.headerText && (
                <p className="mt-3 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  {tpl.headerText}
                </p>
              )}

              {/* Message Body Preview Bubble */}
              <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto">
                {tpl.text}
              </div>

              {tpl.footerText && (
                <p className="mt-1.5 text-[10px] text-slate-400 italic">{tpl.footerText}</p>
              )}

              {Array.isArray(tpl.buttons) && tpl.buttons.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tpl.buttons.map((btn, bIdx) => (
                    <span
                      key={bIdx}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60 text-[10px] font-bold"
                    >
                      <ExternalLink className="w-2.5 h-2.5" />
                      {btn.text}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <button
                onClick={() => handleCopy(tpl.id, tpl.text)}
                className="px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                {copiedId === tpl.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-600 font-semibold">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleOpenModal(tpl)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                  title="Edit Template"
                >
                  <Edit className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(tpl.id)}
                  className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                  title="Delete Template"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Template Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {editingTemplate ? 'Edit Template' : 'Create WhatsApp Message Template'}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Template Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Order Tracking Alert"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Category
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Logistics">Logistics</option>
                    <option value="Billing">Billing & Payments</option>
                    <option value="Sales">Sales & Quotations</option>
                    <option value="Customer Support">Customer Support</option>
                    <option value="Production">Production & QC</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Language
                  </label>
                  <input
                    type="text"
                    value={formData.language}
                    onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Template Content (Supports variables like &#123;&#123;customer_name&#125;&#125;) *
                </label>
                <textarea
                  rows={4}
                  required
                  value={formData.text}
                  onChange={(e) => setFormData({ ...formData, text: e.target.value })}
                  placeholder="Hello {{customer_name}}, your order {{order_id}} has been..."
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl"
                >
                  Save Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
