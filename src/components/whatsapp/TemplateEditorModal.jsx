import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Bold,
  Italic,
  Strikethrough,
  Code,
  ExternalLink,
  Phone,
  CornerUpLeft,
  Copy,
  FileText,
  Video,
  Image as ImageIcon,
  AlertCircle,
  CheckCircle2,
  Send,
  Save,
  CopyPlus,
  Lock
} from 'lucide-react';
import {
  extractTemplatePlaceholders,
  uploadWhatsAppMedia
} from '../../services/whatsappStorageService';

const META_LANGUAGES = [
  { code: 'en', label: 'English (en)' },
  { code: 'en_US', label: 'English (US) (en_US)' },
  { code: 'en_IN', label: 'English (India) (en_IN)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'mr', label: 'Marathi (mr)' },
  { code: 'gu', label: 'Gujarati (gu)' },
  { code: 'ta', label: 'Tamil (ta)' },
  { code: 'te', label: 'Telugu (te)' },
  { code: 'bn', label: 'Bengali (bn)' }
];

const HEADER_TYPES = [
  { value: 'NONE', label: 'None' },
  { value: 'TEXT', label: 'Text' },
  { value: 'IMAGE', label: 'Image' },
  { value: 'VIDEO', label: 'Video' },
  { value: 'DOCUMENT', label: 'Document' }
];

const META_CATEGORIES = [
  { value: 'MARKETING', label: 'Marketing', desc: 'Promotions, updates, offers' },
  { value: 'UTILITY', label: 'Utility', desc: 'Alerts, reminders, orders' },
  { value: 'AUTHENTICATION', label: 'Authentication', desc: 'OTP & passcodes' }
];

function normalizeCategoryValue(rawCategory, metaCategory) {
  const candidate = String(metaCategory || rawCategory || 'UTILITY').toUpperCase();
  if (['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(candidate)) {
    return candidate;
  }
  return 'UTILITY';
}

function formatWhatsAppPreviewSegment(text) {
  if (!text) return null;
  const parts = String(text).split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|```[^`\n]+```)/g);
  return parts.map((part, idx) => {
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
        <code key={idx} className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[11px]">
          {part.slice(3, -3)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function getButtonMetaCounts(buttons) {
  return {
    url: buttons.filter((b) => b.type === 'URL').length,
    phone: buttons.filter((b) => b.type === 'PHONE_NUMBER').length,
    copy: buttons.filter((b) => b.type === 'COPY_CODE').length,
    total: buttons.length
  };
}

export default function TemplateEditorModal({
  editingTemplate,
  isCloning = false,
  onClose,
  onSave,
  onCloneRequest
}) {
  const isEditingExisting = Boolean(editingTemplate?.id) && !isCloning;
  const isLockedMetaFields = Boolean(editingTemplate?.metaTemplateId) && !isCloning;

  const initialName = isCloning && editingTemplate?.name
    ? `${editingTemplate.name}_copy`
    : editingTemplate?.name || '';

  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState(
    normalizeCategoryValue(editingTemplate?.category, editingTemplate?.metaCategory)
  );
  const [language, setLanguage] = useState(editingTemplate?.language || 'en');
  const [headerType, setHeaderType] = useState(
    String(editingTemplate?.headerType || 'NONE').toUpperCase()
  );
  const [headerText, setHeaderText] = useState(editingTemplate?.headerText || '');
  const [headerExample, setHeaderExample] = useState(editingTemplate?.headerExample || '');
  const [headerMediaFile, setHeaderMediaFile] = useState(null);
  const [bodyText, setBodyText] = useState(
    editingTemplate?.text ?? 'Hello {{1}},\n\nYour update from Mamta Super Speciality Hospital.'
  );
  const [exampleVars, setExampleVars] = useState(
    Array.isArray(editingTemplate?.exampleVars) ? editingTemplate.exampleVars : []
  );
  const [footerText, setFooterText] = useState(editingTemplate?.footerText || '');
  const [buttons, setButtons] = useState(
    Array.isArray(editingTemplate?.buttons)
      ? editingTemplate.buttons.map((b) => ({
          type: String(b.type || 'URL').toUpperCase(),
          text: b.text || '',
          url: b.url || '',
          phone_number: b.phone_number || '',
          example: Array.isArray(b.example) ? b.example[0] || '' : b.example || ''
        }))
      : []
  );

  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [savingMode, setSavingMode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [imgPreviewFailed, setImgPreviewFailed] = useState(false);

  const bodyRef = useRef(null);

  const bodyPlaceholders = useMemo(() => extractTemplatePlaceholders(bodyText), [bodyText]);
  const headerPlaceholders = useMemo(
    () => (headerType === 'TEXT' ? extractTemplatePlaceholders(headerText) : []),
    [headerType, headerText]
  );

  const languageOptions = useMemo(() => {
    const exists = META_LANGUAGES.some((l) => l.code === language);
    return exists ? META_LANGUAGES : [{ code: language, label: `${language} (Custom)` }, ...META_LANGUAGES];
  }, [language]);

  const btnCounts = useMemo(() => getButtonMetaCounts(buttons), [buttons]);

  const handleUploadMedia = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploadingMedia(true);
    setHeaderMediaFile(file);
    setImgPreviewFailed(false);
    try {
      const uploaded = await uploadWhatsAppMedia(file, 'template-headers');
      if (uploaded?.publicUrl) {
        setHeaderText(uploaded.publicUrl);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Media upload failed.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const insertAroundBodySelection = (prefix, suffix = prefix) => {
    const el = bodyRef.current;
    if (!el) {
      setBodyText((prev) => `${prev}${prefix}text${suffix}`);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    const selected = bodyText.slice(start, end) || 'text';
    const nextText = `${bodyText.slice(0, start)}${prefix}${selected}${suffix}${bodyText.slice(end)}`;
    setBodyText(nextText);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const insertNextVariable = () => {
    const nextNum = bodyPlaceholders.length > 0 ? Math.max(...bodyPlaceholders) + 1 : 1;
    const token = `{{${nextNum}}}`;
    const el = bodyRef.current;
    if (!el) {
      setBodyText((prev) => `${prev} ${token}`);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    const nextText = `${bodyText.slice(0, start)}${token}${bodyText.slice(end)}`;
    setBodyText(nextText);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleAddButton = (type) => {
    if (buttons.length >= 10) return;
    const defaults = {
      URL: { type: 'URL', text: 'Visit website', url: 'https://', phone_number: '', example: '' },
      PHONE_NUMBER: { type: 'PHONE_NUMBER', text: 'Call phone number', url: '', phone_number: '+91', example: '' },
      QUICK_REPLY: { type: 'QUICK_REPLY', text: 'Yes, interested', url: '', phone_number: '', example: '' },
      COPY_CODE: { type: 'COPY_CODE', text: 'Copy offer code', url: '', phone_number: '', example: 'SAVE10' }
    };
    setButtons((prev) => [...prev, defaults[type] || defaults.QUICK_REPLY]);
  };

  const updateButton = (idx, patch) => {
    setButtons((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  const moveButton = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= buttons.length) return;
    setButtons((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeButton = (idx) => {
    setButtons((prev) => prev.filter((_, i) => i !== idx));
  };

  const previewBodyText = useMemo(() => {
    let rendered = bodyText || '';
    bodyPlaceholders.forEach((num, idx) => {
      const sample = exampleVars[idx]?.trim();
      if (sample) {
        rendered = rendered.replaceAll(`{{${num}}}`, sample);
      }
    });
    return rendered;
  }, [bodyText, bodyPlaceholders, exampleVars]);

  const previewHeaderText = useMemo(() => {
    if (headerType !== 'TEXT') return '';
    if (headerPlaceholders.length > 0 && headerExample.trim()) {
      return headerText.replaceAll(`{{${headerPlaceholders[0]}}}`, headerExample.trim());
    }
    return headerText;
  }, [headerType, headerText, headerPlaceholders, headerExample]);

  const triggerSave = async (syncToMeta) => {
    setErrorMsg('');
    if (!name.trim()) {
      setErrorMsg('Template Name required hai.');
      return;
    }
    if (!bodyText.trim()) {
      setErrorMsg('Template Body message required hai.');
      return;
    }
    if (headerType === 'TEXT' && !headerText.trim()) {
      setErrorMsg('TEXT header choose kiya hai toh Header text bhi dalein.');
      return;
    }

    setSavingMode(syncToMeta ? 'meta' : 'local');
    try {
      await onSave({
        id: isEditingExisting ? editingTemplate.id : null,
        templateCode: isEditingExisting ? editingTemplate.templateCode : null,
        metaTemplateId: isEditingExisting ? editingTemplate.metaTemplateId : null,
        approvalStatus: isEditingExisting ? editingTemplate.approvalStatus : 'APPROVED',
        name: name.trim(),
        category,
        metaCategory: category,
        language,
        headerType,
        headerText: headerType === 'NONE' ? '' : headerText.trim(),
        headerExample: headerType === 'TEXT' ? headerExample.trim() : '',
        headerMediaFile,
        text: bodyText,
        exampleVars: bodyPlaceholders.map((_, idx) => exampleVars[idx] || ''),
        footerText: footerText.trim(),
        buttons,
        syncToMeta
      });
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Template save karne me error aaya.');
    } finally {
      setSavingMode('');
    }
  };

  const safeSlugPreview = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const mediaAccept =
    headerType === 'VIDEO'
      ? 'video/mp4,video/*'
      : headerType === 'DOCUMENT'
      ? 'application/pdf,.pdf,.doc,.docx'
      : 'image/jpeg,image/png,image/*';

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[93vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-3 flex-wrap">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  {isCloning
                    ? 'Clone Template as New'
                    : isEditingExisting
                    ? `Edit Template: ${editingTemplate.name}`
                    : 'Create Meta WhatsApp Template'}
                </h3>
                {editingTemplate?.approvalStatus && !isCloning && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                      editingTemplate.approvalStatus === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : editingTemplate.approvalStatus === 'REJECTED'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" /> {editingTemplate.approvalStatus}
                  </span>
                )}
                {isLockedMetaFields && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    Meta ID: {editingTemplate.metaTemplateId}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Meta WhatsApp Manager style editor — Header, Body variables, Samples, Footer aur Interactive Buttons sabhi edit karein
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isEditingExisting && onCloneRequest && (
              <button
                type="button"
                onClick={() => onCloneRequest(editingTemplate)}
                className="px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                <span>Clone as New</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Left Editor Column */}
          <div className="lg:col-span-7 p-6 space-y-6 overflow-y-auto">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Section 1: Name, Category & Language */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  1. Setup & Category
                </h4>
                {isLockedMetaFields && (
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Meta rule: existing template ka Name & Language locked rehta hai
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Template Name *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isLockedMetaFields}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. patient_notification"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60 disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                  />
                  {!isLockedMetaFields && name && name !== safeSlugPreview && (
                    <p className="text-[10px] text-slate-400 mt-1">
                      Meta slug: <code className="font-mono text-emerald-600">{safeSlugPreview}</code>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Language *
                  </label>
                  <select
                    disabled={isLockedMetaFields}
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60 disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                  >
                    {languageOptions.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  Category *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {META_CATEGORIES.map((cat) => (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setCategory(cat.value)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        category === cat.value
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{cat.label}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {cat.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Section 2: Header */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  2. Header <span className="text-slate-400 font-normal">(Optional)</span>
                </h4>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {HEADER_TYPES.map((ht) => (
                  <button
                    key={ht.value}
                    type="button"
                    onClick={() => {
                      const prevIsMedia = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType);
                      const nextIsMedia = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(ht.value);
                      if (prevIsMedia && !nextIsMedia && /^https?:\/\//i.test(headerText)) {
                        setHeaderText('');
                        setHeaderMediaFile(null);
                      } else if (!prevIsMedia && nextIsMedia && !/^https?:\/\//i.test(headerText)) {
                        setHeaderText('');
                      }
                      setHeaderType(ht.value);
                      setImgPreviewFailed(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      headerType === ht.value
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {ht.label}
                  </button>
                ))}
              </div>

              {headerType === 'TEXT' && (
                <div className="space-y-2.5 bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Header Text ({headerText.length}/60)
                    </label>
                    {headerPlaceholders.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setHeaderText((prev) => `${prev}${prev ? ' ' : ''}{{1}}`)}
                        className="text-[11px] font-bold text-emerald-600 hover:underline cursor-pointer"
                      >
                        + Add Variable &#123;&#123;1&#125;&#125;
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={60}
                    value={headerText}
                    onChange={(e) => setHeaderText(e.target.value)}
                    placeholder="e.g. Daily Task Summary"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  {headerPlaceholders.length > 0 && (
                    <div>
                      <label className="block text-[10px] font-mono font-bold text-slate-500 mb-1">
                        Header Sample Value for &#123;&#123;{headerPlaceholders[0]}&#125;&#125;
                      </label>
                      <input
                        type="text"
                        value={headerExample}
                        onChange={(e) => setHeaderExample(e.target.value)}
                        placeholder="e.g. Digendra"
                        className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType) && (
                <div className="space-y-2.5 bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {headerType} Sample Media URL or Upload
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={headerText}
                      onChange={(e) => {
                        setHeaderText(e.target.value);
                        setImgPreviewFailed(false);
                      }}
                      placeholder={`https://... public ${headerType.toLowerCase()} URL`}
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingMedia ? 'Uploading...' : 'Upload File'}</span>
                      <input
                        type="file"
                        accept={mediaAccept}
                        className="hidden"
                        onChange={handleUploadMedia}
                      />
                    </label>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {headerMediaFile
                      ? `Selected for Meta & Storage: ${headerMediaFile.name}`
                      : 'Tip: "Upload File" se choose ki gayi file Meta WABA review aur live preview dono me kaam karti hai.'}
                  </p>
                </div>
              )}
            </div>

            {/* Section 3: Body & Variable Samples */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  3. Body * <span className="text-slate-400 font-normal">({bodyText.length}/1024)</span>
                </h4>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertAroundBodySelection('*')}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Bold (*text*)"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAroundBodySelection('_')}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Italic (_text_)"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAroundBodySelection('~')}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Strikethrough (~text~)"
                  >
                    <Strikethrough className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAroundBodySelection('```')}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Monospace"
                  >
                    <Code className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={insertNextVariable}
                    className="ml-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Variable
                  </button>
                </div>
              </div>

              <textarea
                ref={bodyRef}
                rows={7}
                required
                maxLength={1024}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                placeholder="Dear {{1}}, ..."
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white leading-relaxed focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />

              {bodyPlaceholders.length > 0 && (
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Variable Samples (Meta Approval & Live Preview ke liye)
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {bodyPlaceholders.length} variable{bodyPlaceholders.length > 1 ? 's' : ''} detected
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {bodyPlaceholders.map((num, idx) => (
                      <div key={num}>
                        <label className="block text-[10px] font-mono font-bold text-slate-500 mb-1">
                          Sample for &#123;&#123;{num}&#125;&#125;
                        </label>
                        <input
                          type="text"
                          value={exampleVars[idx] || ''}
                          onChange={(e) => {
                            const next = [...exampleVars];
                            next[idx] = e.target.value;
                            setExampleVars(next);
                          }}
                          placeholder={`Example value for {{${num}}}`}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Section 4: Footer */}
            <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  4. Footer <span className="text-slate-400 font-normal">(Optional • {footerText.length}/60)</span>
                </h4>
              </div>
              <input
                type="text"
                maxLength={60}
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="e.g. Mamta Super Speciality Hospital"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {/* Section 5: Interactive Buttons */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  5. Buttons <span className="text-slate-400 font-normal">(Optional • {btnCounts.total}/10)</span>
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={btnCounts.total >= 10 || btnCounts.url >= 2}
                    onClick={() => handleAddButton('URL')}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" /> + Website URL ({btnCounts.url}/2)
                  </button>
                  <button
                    type="button"
                    disabled={btnCounts.total >= 10 || btnCounts.phone >= 1}
                    onClick={() => handleAddButton('PHONE_NUMBER')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                  >
                    <Phone className="w-3 h-3" /> + Call Phone ({btnCounts.phone}/1)
                  </button>
                  <button
                    type="button"
                    disabled={btnCounts.total >= 10}
                    onClick={() => handleAddButton('QUICK_REPLY')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                  >
                    <CornerUpLeft className="w-3 h-3" /> + Quick Reply
                  </button>
                  <button
                    type="button"
                    disabled={btnCounts.total >= 10 || btnCounts.copy >= 1}
                    onClick={() => handleAddButton('COPY_CODE')}
                    className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> + Copy Code
                  </button>
                </div>
              </div>

              {buttons.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic">
                  Koi button add nahi hai. Upar wale buttons se Visit Website, Location URL, Call Phone Number ya Quick Reply jodein.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {buttons.map((btn, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                          #{idx + 1} {btn.type}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveButton(idx, -1)}
                            className="p-1 text-slate-400 hover:text-slate-600 disabled:opacity-30 cursor-pointer"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === buttons.length - 1}
                            onClick={() => moveButton(idx, 1)}
                            className="p-1 text-slate-400 hover:text-slate-600 disabled:opacity-30 cursor-pointer"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeButton(idx)}
                            className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                            title="Delete Button"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            Type
                          </label>
                          <select
                            value={btn.type}
                            onChange={(e) => updateButton(idx, { type: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          >
                            <option value="URL">Visit Website (URL)</option>
                            <option value="PHONE_NUMBER">Call Phone Number</option>
                            <option value="QUICK_REPLY">Quick Reply</option>
                            <option value="COPY_CODE">Copy Offer Code</option>
                          </select>
                        </div>

                        {btn.type !== 'COPY_CODE' ? (
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 mb-1">
                              Button Text ({(btn.text || '').length}/25)
                            </label>
                            <input
                              type="text"
                              maxLength={25}
                              value={btn.text || ''}
                              onChange={(e) => updateButton(idx, { text: e.target.value })}
                              placeholder="e.g. Visit website"
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 mb-1">
                              Sample Offer Code
                            </label>
                            <input
                              type="text"
                              maxLength={15}
                              value={btn.example || ''}
                              onChange={(e) => updateButton(idx, { example: e.target.value })}
                              placeholder="e.g. SAVE10"
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                            />
                          </div>
                        )}
                      </div>

                      {btn.type === 'URL' && (
                        <div className="space-y-2">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[10px] font-bold text-slate-500">
                                Website / Location URL
                              </label>
                              {!/\{\{1\}\}/.test(btn.url || '') && (
                                <button
                                  type="button"
                                  onClick={() => updateButton(idx, { url: `${btn.url || 'https://example.com/'}{{1}}` })}
                                  className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                                >
                                  + Dynamic suffix &#123;&#123;1&#125;&#125;
                                </button>
                              )}
                            </div>
                            <input
                              type="url"
                              value={btn.url || ''}
                              onChange={(e) => updateButton(idx, { url: e.target.value })}
                              placeholder="https://mamtasuperspecialityhospital.com/"
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                            />
                          </div>
                          {/\{\{1\}\}/.test(btn.url || '') && (
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                                Sample Full URL (for &#123;&#123;1&#125;&#125; review)
                              </label>
                              <input
                                type="url"
                                value={btn.example || ''}
                                onChange={(e) => updateButton(idx, { example: e.target.value })}
                                placeholder={(btn.url || '').replace('{{1}}', '123')}
                                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {btn.type === 'PHONE_NUMBER' && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            Phone Number (with country code, e.g. +919039554200)
                          </label>
                          <input
                            type="text"
                            value={btn.phone_number || ''}
                            onChange={(e) => updateButton(idx, { phone_number: e.target.value })}
                            placeholder="+919039554200"
                            className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Live WhatsApp Phone Preview Column */}
          <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-950/60 p-6 flex flex-col justify-between">
            <div className="space-y-3 lg:sticky lg:top-0">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Live WhatsApp Preview
                </h4>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold">
                  {category} • {language}
                </span>
              </div>

              {/* Phone Frame */}
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-lg bg-[#efeae2] dark:bg-[#0b141a]">
                {/* WhatsApp Top Bar */}
                <div className="px-4 py-2.5 bg-[#075e54] dark:bg-[#202c33] text-white flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-white/30 flex items-center justify-center text-xs font-black">
                    M
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate flex items-center gap-1">
                      Mamta Super Speciality Hospital
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    </div>
                    <div className="text-[10px] text-emerald-100/80 truncate font-mono">
                      {safeSlugPreview || 'template_name'}
                    </div>
                  </div>
                </div>

                {/* Chat Bubble Canvas */}
                <div className="p-4">
                  <div className="max-w-sm bg-white dark:bg-[#202c33] rounded-2xl rounded-tl-xs shadow-sm overflow-hidden border border-black/5 dark:border-white/5">
                    {/* Media / Text Header */}
                    {headerType === 'IMAGE' && (
                      <div className="p-1.5 pb-0">
                        {headerText && !imgPreviewFailed ? (
                          <img
                            src={headerText}
                            alt="Template header"
                            className="w-full h-40 object-cover rounded-xl bg-slate-100 dark:bg-slate-800"
                            onError={() => setImgPreviewFailed(true)}
                          />
                        ) : (
                          <div className="w-full h-32 rounded-xl bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center text-slate-400 gap-1">
                            <ImageIcon className="w-6 h-6" />
                            <span className="text-[10px]">Image Header</span>
                          </div>
                        )}
                      </div>
                    )}

                    {headerType === 'VIDEO' && (
                      <div className="p-1.5 pb-0">
                        <div className="w-full h-28 rounded-xl bg-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1">
                          <Video className="w-6 h-6 text-emerald-400" />
                          <span className="text-[10px] font-semibold">Video Header</span>
                        </div>
                      </div>
                    )}

                    {headerType === 'DOCUMENT' && (
                      <div className="p-2 pb-0">
                        <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200">
                          <FileText className="w-5 h-5 text-rose-500 shrink-0" />
                          <span className="text-[11px] font-semibold truncate">
                            {headerMediaFile?.name || 'Document Header.pdf'}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="px-3.5 pt-2.5 pb-2 space-y-1.5">
                      {headerType === 'TEXT' && previewHeaderText && (
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                          {previewHeaderText}
                        </p>
                      )}

                      <div className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed break-words">
                        {formatWhatsAppPreviewSegment(previewBodyText) || (
                          <span className="text-slate-400 italic">Template message body...</span>
                        )}
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-0.5">
                        <span className="text-[10px] text-slate-400 dark:text-slate-400 truncate">
                          {footerText}
                        </span>
                        <span className="text-[9px] text-slate-400 shrink-0">11:45 AM</span>
                      </div>
                    </div>

                    {/* Buttons Preview */}
                    {buttons.length > 0 && (
                      <div className="border-t border-slate-100 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-700/80">
                        {buttons.map((btn, idx) => (
                          <div
                            key={idx}
                            className="py-2 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#027eb5] dark:text-[#53bdeb]"
                          >
                            {btn.type === 'PHONE_NUMBER' && <Phone className="w-3.5 h-3.5" />}
                            {btn.type === 'URL' && <ExternalLink className="w-3.5 h-3.5" />}
                            {btn.type === 'QUICK_REPLY' && <CornerUpLeft className="w-3.5 h-3.5" />}
                            {btn.type === 'COPY_CODE' && <Copy className="w-3.5 h-3.5" />}
                            <span>
                              {btn.type === 'COPY_CODE'
                                ? `Copy offer code (${btn.example || 'CODE'})`
                                : btn.text || 'Button'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <p className="font-bold text-slate-700 dark:text-slate-200">Save Options:</p>
                <p>
                  • <strong>Save in App &amp; Supabase</strong>: Sabhi fields (Header, Body, Footer, Buttons, Samples) CRM database me turant save karta hai.
                </p>
                <p>
                  • <strong>Submit to Meta WABA</strong>: Changes seedha Meta Cloud API par bhejta hai (edited/new template Meta review me `PENDING` state me jata hai).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(savingMode)}
            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(savingMode)}
              onClick={() => triggerSave(false)}
              className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingMode === 'local' ? 'Saving...' : 'Save in App & DB'}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(savingMode)}
              onClick={() => triggerSave(true)}
              className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md shadow-emerald-500/20 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {savingMode === 'meta'
                  ? 'Submitting to Meta...'
                  : isEditingExisting && editingTemplate?.metaTemplateId
                  ? 'Submit Edit to Meta WABA'
                  : 'Submit Template to Meta WABA'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
