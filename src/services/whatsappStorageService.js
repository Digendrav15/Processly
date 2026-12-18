/**
 * WhatsApp Business & Meta Cloud API Storage Service
 *
 * Syncs with Supabase tables:
 * - public.whatsapp_settings
 * - public.whatsapp_chats
 * - public.whatsapp_messages
 * - public.whatsapp_templates
 * - public.whatsapp_webhook_logs
 *
 * Maintains a synchronous LocalStorage read cache so badges, sidebar summaries,
 * and AI agent snapshots keep working without blocking render, while all mutations
 * persist to Supabase and broadcast via Realtime + `whatsapp_storage_update`.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase';

export const WHATSAPP_KEYS = {
  CHATS: 'wa_chats_v1',
  TEMPLATES: 'wa_templates_v1',
  SETTINGS: 'wa_settings_v1',
  SEEDED: 'wa_seeded_v1'
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUUID(val) {
  return typeof val === 'string' && UUID_REGEX.test(val);
}

export function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function normalizePhoneToWaId(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return '';
  // Default 10-digit Indian numbers to 91 country code if no country prefix provided
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildDefaultAvatar(name = 'Customer') {
  const encoded = encodeURIComponent(name.trim() || 'Customer');
  return `https://ui-avatars.com/api/?name=${encoded}&background=059669&color=ffffff&bold=true`;
}

// Event Dispatcher for cross-component reactivity
export function notifyWhatsAppUpdate(key = 'ALL', detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('whatsapp_storage_update', {
        detail: { key, ...detail }
      })
    );
  }
}

const WA_NOTIFIED_STORAGE_KEY = 'wa_notified_msg_ids_v1';
const seenInboundMessageIds = new Set();
let hasCompletedInitialWhatsAppSync = false;

function loadNotifiedIdSet() {
  try {
    const raw = JSON.parse(localStorage.getItem(WA_NOTIFIED_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function rememberNotifiedId(msgId) {
  if (!msgId) return;
  seenInboundMessageIds.add(msgId);
  try {
    const prev = loadNotifiedIdSet().filter((id) => id !== msgId);
    const next = [...prev, msgId].slice(-120);
    localStorage.setItem(WA_NOTIFIED_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function emitIncomingWhatsAppNotification(chat, msg) {
  if (typeof window === 'undefined' || !chat || !msg) return;
  const preview =
    msg.text ||
    (msg.fileName ? `📄 ${msg.fileName}` : msg.mediaType && msg.mediaType !== 'text' ? `📎 ${msg.mediaType}` : 'New WhatsApp message');

  window.dispatchEvent(
    new CustomEvent('whatsapp_incoming_notification', {
      detail: {
        chatId: chat.id,
        messageId: msg.id,
        customerName: chat.name || chat.phone || 'Customer',
        phone: chat.phone || '',
        avatar: chat.avatar || buildDefaultAvatar(chat.name || 'Customer'),
        text: preview,
        mediaType: msg.mediaType || 'text',
        timestamp: msg.timestamp || new Date().toISOString()
      }
    })
  );
}

// LocalStorage Helpers
export function getWAData(key, defaultValue = []) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw === 'null' || raw === 'undefined') return defaultValue;
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error reading ${key} from LocalStorage:`, err);
    return defaultValue;
  }
}

export function setWAData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    notifyWhatsAppUpdate(key);
    return true;
  } catch (err) {
    console.error(`Error saving ${key} to LocalStorage:`, err);
    return false;
  }
}

// Available Agents in the ERP (fallback if public.users has not loaded)
export const ERP_AGENTS = [
  { id: 'usr-admin-1', name: 'System Administrator', role: 'Admin' },
  { id: 'usr-manager-1', name: 'Operations Manager', role: 'Manager' },
  { id: 'usr-sales-1', name: 'Sales Executive', role: 'Sales' }
];

// Fallback list kept empty so only real synced Meta / Supabase templates display
export const DEFAULT_TEMPLATES = [];

const DEFAULT_SETTINGS = {
  id: null,
  phoneNumber: '',
  phoneNumberId: (import.meta.env.VITE_WHATSAPP_PHONE_NUMBER_ID || '').trim(),
  wabaId: (import.meta.env.VITE_WHATSAPP_WABA_ID || '').trim(),
  webhookUrl: (import.meta.env.VITE_WHATSAPP_OUTBOUND_WEBHOOK_URL || '').trim(),
  verifyToken: (import.meta.env.VITE_WHATSAPP_VERIFY_TOKEN || '').trim(),
  accessToken: '',
  appSecret: '',
  apiVersion: (import.meta.env.VITE_WHATSAPP_API_VERSION || 'v21.0').trim(),
  syncStatus: 'Disconnected',
  businessName: 'Processly ERP',
  autoReplyEnabled: false,
  lastSyncTime: null
};

export function getWhatsAppIncomingWebhookUrl() {
  return (import.meta.env.VITE_WHATSAPP_WEBHOOK_URL || '').trim();
}

// -------------------------------------------------------------
// Row Normalizers (Supabase <-> Frontend Shape)
// -------------------------------------------------------------

function normalizeSettingsRow(row) {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    id: row.id || null,
    businessName: row.business_name || DEFAULT_SETTINGS.businessName,
    phoneNumber: row.phone_number || '',
    phoneNumberId: row.phone_number_id || DEFAULT_SETTINGS.phoneNumberId,
    wabaId: row.waba_id || DEFAULT_SETTINGS.wabaId,
    webhookUrl: row.webhook_url || DEFAULT_SETTINGS.webhookUrl,
    verifyToken: row.verify_token || DEFAULT_SETTINGS.verifyToken,
    accessToken: row.access_token || '',
    appSecret: row.app_secret || '',
    apiVersion: row.api_version || DEFAULT_SETTINGS.apiVersion,
    syncStatus: row.sync_status || 'Disconnected',
    autoReplyEnabled: Boolean(row.auto_reply_enabled),
    lastSyncTime: row.last_sync_time || row.updated_at || null
  };
}

export function extractTemplatePlaceholders(text = '') {
  const matches = [...String(text || '').matchAll(/\{\{(\d+)\}\}/g)];
  return [...new Set(matches.map((m) => Number(m[1])))].sort((a, b) => a - b);
}

function getTemplateExampleVars(templateCode) {
  try {
    const map = JSON.parse(localStorage.getItem('wa_tpl_examples_v1') || '{}');
    return Array.isArray(map[templateCode]) ? map[templateCode] : [];
  } catch {
    return [];
  }
}

function getTemplateHeaderExample(templateCode) {
  try {
    const map = JSON.parse(localStorage.getItem('wa_tpl_header_examples_v1') || '{}');
    return typeof map[templateCode] === 'string' ? map[templateCode] : '';
  } catch {
    return '';
  }
}

function saveTemplateExamplesToStorage(templateCode, exampleVars = [], headerExample = '') {
  if (!templateCode) return;
  try {
    const varsMap = JSON.parse(localStorage.getItem('wa_tpl_examples_v1') || '{}');
    if (Array.isArray(exampleVars) && exampleVars.length > 0) {
      varsMap[templateCode] = exampleVars;
    } else {
      delete varsMap[templateCode];
    }
    localStorage.setItem('wa_tpl_examples_v1', JSON.stringify(varsMap));

    const hdrMap = JSON.parse(localStorage.getItem('wa_tpl_header_examples_v1') || '{}');
    if (headerExample && String(headerExample).trim()) {
      hdrMap[templateCode] = String(headerExample).trim();
    } else {
      delete hdrMap[templateCode];
    }
    localStorage.setItem('wa_tpl_header_examples_v1', JSON.stringify(hdrMap));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeTemplateRow(row) {
  if (!row) return null;
  const code = row.template_code || row.id;
  return {
    id: row.id,
    templateCode: code,
    metaTemplateId: row.meta_template_id || null,
    name: row.name,
    category: row.category || 'UTILITY',
    metaCategory: row.meta_category || 'UTILITY',
    language: row.language || 'en',
    headerType: row.header_type || 'NONE',
    headerText: row.header_text || '',
    headerExample: getTemplateHeaderExample(code),
    text: row.body_text || '',
    footerText: row.footer_text || '',
    buttons: Array.isArray(row.buttons) ? row.buttons : [],
    exampleVars: getTemplateExampleVars(code),
    preview: row.preview_text || row.body_text || '',
    approvalStatus: row.approval_status || 'APPROVED'
  };
}

function normalizeMessageRow(row, msgMap = null) {
  if (!row) return null;
  const replySource =
    row.reply_to_message_id && msgMap ? msgMap.get(row.reply_to_message_id) : null;

  return {
    id: row.id,
    chatId: row.chat_id,
    waMessageId: row.wa_message_id || null,
    direction: row.direction || (row.sender === 'customer' ? 'inbound' : 'outbound'),
    sender: row.sender || 'agent',
    senderId: row.sender_id || null,
    senderName: row.sender_name || (row.sender === 'customer' ? 'Customer' : 'Administrator'),
    text: row.message_text || '',
    mediaType: row.media_type || 'text',
    mediaId: row.media_id || null,
    mediaUrl: row.media_url || null,
    fileName: row.file_name || null,
    fileSize: row.file_size || null,
    templateName: row.template_name || null,
    templateParams: row.template_params || null,
    replyToId: row.reply_to_message_id || null,
    replyTo: replySource
      ? {
          id: replySource.id,
          sender: replySource.sender,
          text: replySource.message_text || '',
          mediaType: replySource.media_type || 'text'
        }
      : null,
    isForwarded: Boolean(row.is_forwarded),
    timestamp: row.created_at || new Date().toISOString(),
    status: row.status || 'sent',
    errorCode: row.error_code || null,
    errorMessage: row.error_message || null,
    reactions: Array.isArray(row.reactions) ? row.reactions : []
  };
}

function normalizeChatRow(row, messages = []) {
  if (!row) return null;
  const name = row.customer_name || row.phone || 'Unknown Contact';
  const erpData = row.erp_data && typeof row.erp_data === 'object' ? row.erp_data : {};
  const isGroup = Boolean(erpData.isGroup || String(row.wa_id || '').startsWith('group_'));
  const groupMembers = Array.isArray(erpData.members) ? erpData.members : [];
  const latestMsg = Array.isArray(messages) && messages.length > 0 ? messages[messages.length - 1] : null;
  const unreadMsgsFromList = Array.isArray(messages)
    ? messages.filter((m) => m.sender === 'customer' && m.status !== 'read').length
    : 0;
  const unreadCount = Math.max(Number(row.unread_count || 0), unreadMsgsFromList);
  const latestMsgText = latestMsg
    ? latestMsg.text || (latestMsg.fileName ? `📄 ${latestMsg.fileName}` : `[${latestMsg.mediaType || 'message'}]`)
    : '';
  const latestMsgTs = latestMsg?.timestamp ? new Date(latestMsg.timestamp).getTime() : 0;
  const rowMsgTs = row.last_message_time ? new Date(row.last_message_time).getTime() : 0;
  const effectiveLastMessage =
    latestMsgTs > rowMsgTs && latestMsgText ? latestMsgText : row.last_message || latestMsgText;
  const effectiveLastTime =
    latestMsgTs > rowMsgTs
      ? latestMsg.timestamp
      : row.last_message_time || row.updated_at || row.created_at;

  return {
    id: row.id,
    waId: row.wa_id || normalizePhoneToWaId(row.phone),
    phone: row.phone || '',
    name,
    company: row.company || (isGroup ? `WhatsApp Group • ${groupMembers.length} members` : 'WhatsApp Contact'),
    avatar: row.avatar_url || buildDefaultAvatar(name),
    status: row.status || 'open',
    assignedToId: row.assigned_to_id || null,
    assignedTo: row.assigned_to_name || 'Unassigned',
    unreadCount,
    lastMessage: effectiveLastMessage,
    lastMessageTime: effectiveLastTime,
    lastCustomerMessageAt: row.last_customer_message_at || null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    erpData,
    isGroup,
    groupDescription: erpData.description || '',
    groupMembers,
    about: erpData.about || '',
    botPaused: Boolean(erpData.botPaused),
    messages
  };
}

// Initialize Local Cache
export function initWhatsAppSeedData() {
  const seeded = localStorage.getItem(WHATSAPP_KEYS.SEEDED);
  if (seeded === 'true') return;

  if (!localStorage.getItem(WHATSAPP_KEYS.CHATS)) {
    setWAData(WHATSAPP_KEYS.CHATS, []);
  }
  if (!localStorage.getItem(WHATSAPP_KEYS.TEMPLATES)) {
    setWAData(WHATSAPP_KEYS.TEMPLATES, DEFAULT_TEMPLATES);
  }
  if (!localStorage.getItem(WHATSAPP_KEYS.SETTINGS)) {
    setWAData(WHATSAPP_KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
  }
  localStorage.setItem(WHATSAPP_KEYS.SEEDED, 'true');
}

// -------------------------------------------------------------
// Supabase Sync & Realtime Subscriptions
// -------------------------------------------------------------

export async function syncWhatsAppSettingsFromDB() {
  initWhatsAppSeedData();
  if (!isSupabaseConfigured) return getWhatsAppSettings();

  try {
    const { data, error } = await supabase
      .from('whatsapp_settings')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0) {
      const normalized = normalizeSettingsRow(data[0]);
      setWAData(WHATSAPP_KEYS.SETTINGS, normalized);
      return normalized;
    }
  } catch (err) {
    console.warn('[whatsappStorageService] Failed to sync whatsapp_settings:', err);
  }
  return getWhatsAppSettings();
}

export async function syncWhatsAppTemplatesFromDB() {
  initWhatsAppSeedData();
  if (!isSupabaseConfigured) return getWhatsAppTemplates();

  try {
    const { data, error } = await supabase
      .from('whatsapp_templates')
      .select('*')
      .order('template_code', { ascending: true });

    if (!error && Array.isArray(data)) {
      const normalized = data.map(normalizeTemplateRow).filter(Boolean);
      setWAData(WHATSAPP_KEYS.TEMPLATES, normalized);
      return normalized;
    }
  } catch (err) {
    console.warn('[whatsappStorageService] Failed to sync whatsapp_templates:', err);
  }
  return getWhatsAppTemplates();
}

export async function syncWhatsAppTemplatesFromMeta(overrideSettings = null) {
  let settings = overrideSettings || getWhatsAppSettings();
  if (!settings?.wabaId || !settings?.accessToken) {
    settings = await syncWhatsAppSettingsFromDB();
  }
  if (!settings?.wabaId || !settings?.accessToken) {
    return syncWhatsAppTemplatesFromDB();
  }

  const version = settings.apiVersion || 'v21.0';
  const url = `https://graph.facebook.com/${version}/${settings.wabaId}/message_templates?fields=id,name,status,category,language,components&limit=100`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${settings.accessToken}` }
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Meta templates fetch failed (${response.status})`);
  }

  const rawTemplates = Array.isArray(payload?.data) ? payload.data : [];
  const examplesMap = {};
  const headerExamplesMap = {};

  const dbRows = rawTemplates.map((tpl) => {
    const components = Array.isArray(tpl.components) ? tpl.components : [];
    const headerComp = components.find((c) => c.type === 'HEADER');
    const bodyComp = components.find((c) => c.type === 'BODY');
    const footerComp = components.find((c) => c.type === 'FOOTER');
    const buttonsComp = components.find((c) => c.type === 'BUTTONS');

    const headerType = headerComp?.format || (headerComp ? 'TEXT' : 'NONE');
    const headerText =
      headerType === 'TEXT'
        ? headerComp?.text || ''
        : headerComp?.example?.header_handle?.[0] || '';
    const headerEx = Array.isArray(headerComp?.example?.header_text)
      ? headerComp.example.header_text[0] || ''
      : '';
    const bodyText = bodyComp?.text || '';
    const footerText = footerComp?.text || '';
    const buttons = Array.isArray(buttonsComp?.buttons) ? buttonsComp.buttons : [];
    const templateCode = `META_${tpl.name}_${tpl.language || 'en'}`;

    const exVars = Array.isArray(bodyComp?.example?.body_text?.[0])
      ? bodyComp.example.body_text[0]
      : [];
    if (exVars.length > 0) {
      examplesMap[templateCode] = exVars;
    }
    if (headerEx) {
      headerExamplesMap[templateCode] = headerEx;
    }

    return {
      template_code: templateCode,
      meta_template_id: String(tpl.id),
      name: tpl.name,
      category: tpl.category || 'UTILITY',
      meta_category: tpl.category || 'UTILITY',
      language: tpl.language || 'en',
      header_type: headerType,
      header_text: headerText,
      body_text: bodyText,
      footer_text: footerText,
      buttons,
      preview_text: bodyText.slice(0, 120),
      approval_status: tpl.status || 'APPROVED',
      updated_at: new Date().toISOString()
    };
  });

  try {
    const existingMap = JSON.parse(localStorage.getItem('wa_tpl_examples_v1') || '{}');
    localStorage.setItem('wa_tpl_examples_v1', JSON.stringify({ ...existingMap, ...examplesMap }));
    const existingHdrMap = JSON.parse(localStorage.getItem('wa_tpl_header_examples_v1') || '{}');
    localStorage.setItem(
      'wa_tpl_header_examples_v1',
      JSON.stringify({ ...existingHdrMap, ...headerExamplesMap })
    );
  } catch {
    // Ignore storage quota errors
  }

  if (isSupabaseConfigured && dbRows.length > 0) {
    try {
      // Remove legacy placeholder TPL-001..TPL-005 rows if present
      await supabase
        .from('whatsapp_templates')
        .delete()
        .in('template_code', ['TPL-001', 'TPL-002', 'TPL-003', 'TPL-004', 'TPL-005']);

      await supabase
        .from('whatsapp_templates')
        .upsert(dbRows, { onConflict: 'template_code' });

      return await syncWhatsAppTemplatesFromDB();
    } catch (err) {
      console.warn('[whatsappStorageService] Failed saving Meta templates to Supabase:', err);
    }
  }

  const normalizedLocal = dbRows.map((row, idx) =>
    normalizeTemplateRow({ id: `meta-${row.meta_template_id || idx}`, ...row })
  );
  setWAData(WHATSAPP_KEYS.TEMPLATES, normalizedLocal);
  return normalizedLocal;
}

export async function syncWhatsAppChatsFromDB() {
  initWhatsAppSeedData();
  if (!isSupabaseConfigured) return getWhatsAppChats();

  try {
    const [chatsRes, msgsRes] = await Promise.all([
      supabase
        .from('whatsapp_chats')
        .select('*')
        .order('last_message_time', { ascending: false, nullsFirst: false }),
      supabase
        .from('whatsapp_messages')
        .select('*')
        .order('created_at', { ascending: true })
    ]);

    if (chatsRes.error) {
      console.warn('[whatsappStorageService] whatsapp_chats query warning:', chatsRes.error.message);
      return getWhatsAppChats();
    }

    const rawChats = Array.isArray(chatsRes.data) ? chatsRes.data : [];
    const rawMsgs = !msgsRes.error && Array.isArray(msgsRes.data) ? msgsRes.data : [];

    const rawMsgById = new Map(rawMsgs.map((m) => [m.id, m]));
    const msgsByChat = new Map();

    rawMsgs.forEach((m) => {
      const normalizedMsg = normalizeMessageRow(m, rawMsgById);
      if (!normalizedMsg) return;
      if (!msgsByChat.has(m.chat_id)) msgsByChat.set(m.chat_id, []);
      msgsByChat.get(m.chat_id).push(normalizedMsg);
    });

    const normalizedChats = rawChats
      .map((chatRow) => normalizeChatRow(chatRow, msgsByChat.get(chatRow.id) || []))
      .filter(Boolean)
      .sort((a, b) => new Date(b.lastMessageTime || 0).getTime() - new Date(a.lastMessageTime || 0).getTime());

    // Detect brand new incoming customer messages for top-side notifications
    const storedNotifiedIds = new Set(loadNotifiedIdSet());
    if (!hasCompletedInitialWhatsAppSync) {
      normalizedChats.forEach((c) => {
        (c.messages || []).forEach((m) => {
          if (m.sender === 'customer' && m.id) {
            seenInboundMessageIds.add(m.id);
          }
        });
      });
      hasCompletedInitialWhatsAppSync = true;
    } else {
      const nowMs = Date.now();
      normalizedChats.forEach((c) => {
        (c.messages || []).forEach((m) => {
          if (m.sender !== 'customer' || !m.id) return;
          if (seenInboundMessageIds.has(m.id)) return;
          seenInboundMessageIds.add(m.id);

          if (m.status === 'read' || storedNotifiedIds.has(m.id)) return;
          const msgAgeMs = nowMs - new Date(m.timestamp || 0).getTime();
          if (Number.isFinite(msgAgeMs) && msgAgeMs < 10 * 60 * 1000) {
            rememberNotifiedId(m.id);
            emitIncomingWhatsAppNotification(c, m);
          }
        });
      });
    }

    setWAData(WHATSAPP_KEYS.CHATS, normalizedChats);
    return normalizedChats;
  } catch (err) {
    console.warn('[whatsappStorageService] Failed to sync chats from Supabase:', err);
    return getWhatsAppChats();
  }
}

export async function initWhatsAppFromSupabase() {
  const settings = await syncWhatsAppSettingsFromDB();
  const [templates, chats] = await Promise.all([
    settings?.wabaId && settings?.accessToken
      ? syncWhatsAppTemplatesFromMeta(settings).catch(() => syncWhatsAppTemplatesFromDB())
      : syncWhatsAppTemplatesFromDB(),
    syncWhatsAppChatsFromDB()
  ]);
  return { settings, templates, chats };
}

let sharedRealtimeChannel = null;
let sharedRealtimeRefCount = 0;
let sharedSyncTimer = null;

/**
 * Subscribe to Supabase Realtime updates on whatsapp_chats & whatsapp_messages (ref-counted)
 */
export function subscribeWhatsAppRealtime() {
  if (!isSupabaseConfigured) return () => {};

  sharedRealtimeRefCount += 1;

  if (!sharedRealtimeChannel) {
    const triggerSync = () => {
      if (sharedSyncTimer) clearTimeout(sharedSyncTimer);
      sharedSyncTimer = setTimeout(() => {
        syncWhatsAppChatsFromDB();
      }, 250);
    };

    sharedRealtimeChannel = supabase
      .channel('processly-whatsapp-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_chats' },
        triggerSync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_messages' },
        triggerSync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_templates' },
        () => syncWhatsAppTemplatesFromDB()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_settings' },
        () => syncWhatsAppSettingsFromDB()
      )
      .subscribe();
  }

  let unsubscribed = false;
  return () => {
    if (unsubscribed) return;
    unsubscribed = true;
    sharedRealtimeRefCount = Math.max(0, sharedRealtimeRefCount - 1);
    if (sharedRealtimeRefCount === 0 && sharedRealtimeChannel) {
      if (sharedSyncTimer) {
        clearTimeout(sharedSyncTimer);
        sharedSyncTimer = null;
      }
      supabase.removeChannel(sharedRealtimeChannel);
      sharedRealtimeChannel = null;
    }
  };
}

export const WHATSAPP_MEDIA_BUCKET = 'WhatsApp_Media';
const FALLBACK_MEDIA_BUCKET = 'Profile_Images';

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Upload WhatsApp attachment (Image, Video, Document, Voice Note) to Supabase Storage
 * Returns public HTTPS URL so both n8n and Meta WhatsApp Cloud API can access the file.
 */
export async function uploadWhatsAppMedia(file, chatId = 'chat') {
  if (!file) throw new Error('No file provided');
  const MAX_SIZE = 16 * 1024 * 1024; // Meta WhatsApp Cloud API document/video/audio limit friendly
  if (file.size > MAX_SIZE) {
    throw new Error('File size exceeds 16 MB limit for WhatsApp media.');
  }

  const rawName = file.name || `voice_${Date.now()}.webm`;
  const cleanFileName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const cleanChatId = String(chatId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = `whatsapp/${cleanChatId}/${Date.now()}_${cleanFileName}`;

  if (isSupabaseConfigured) {
    const bucketsToTry = [WHATSAPP_MEDIA_BUCKET, FALLBACK_MEDIA_BUCKET];
    let lastError = null;

    for (const bucket of bucketsToTry) {
      try {
        const { error } = await supabase.storage.from(bucket).upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type || 'application/octet-stream'
        });

        if (!error) {
          const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(filePath);
          if (urlData?.publicUrl) {
            return {
              publicUrl: urlData.publicUrl,
              filePath,
              fileName: rawName,
              fileSize: formatBytes(file.size),
              mimeType: file.type || 'application/octet-stream'
            };
          }
        } else {
          lastError = error;
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error(
      lastError?.message ||
        `Upload failed. Please create a public Supabase Storage bucket named "${WHATSAPP_MEDIA_BUCKET}".`
    );
  }

  // Offline local fallback (Data URL)
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  return {
    publicUrl: dataUrl,
    filePath,
    fileName: rawName,
    fileSize: formatBytes(file.size),
    mimeType: file.type || 'application/octet-stream'
  };
}

// -------------------------------------------------------------
// Official Meta WhatsApp Cloud API & n8n Outbound Helpers
// -------------------------------------------------------------

async function dispatchViaN8nWebhook(chat, messagePayload, messageId, settings) {
  if (!settings?.webhookUrl) return { skipped: true };

  const recipientWaId = chat.waId || normalizePhoneToWaId(chat.phone);
  const body = {
    event: 'outbound_message',
    chatId: chat.id,
    messageId,
    waId: recipientWaId,
    phone: chat.phone,
    customerName: chat.name,
    company: chat.company,
    direction: 'outbound',
    senderName: messagePayload.senderName || 'Administrator',
    messageType: messagePayload.mediaType || 'text',
    text: messagePayload.text || '',
    mediaUrl: messagePayload.mediaUrl || null,
    fileName: messagePayload.fileName || null,
    fileSize: messagePayload.fileSize || null,
    mimeType: messagePayload.mimeType || null,
    templateName: messagePayload.templateName || null,
    templateLanguage: messagePayload.templateLanguage || null,
    templateParams: messagePayload.templateParams || null,
    replyToWamid: messagePayload.replyTo?.waMessageId || null,
    isForwarded: Boolean(messagePayload.isForwarded),
    metaConfig: {
      phoneNumberId: settings.phoneNumberId || '',
      wabaId: settings.wabaId || '',
      apiVersion: settings.apiVersion || 'v21.0'
    },
    timestamp: new Date().toISOString()
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(settings.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    const rawText = await response.text();
    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    const item = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!response.ok) {
      return {
        ok: false,
        errorCode: String(response.status),
        errorMessage: item?.message || item?.error?.message || rawText || `n8n HTTP ${response.status}`
      };
    }

    const waMessageId =
      item?.waMessageId ||
      item?.wa_message_id ||
      item?.messages?.[0]?.id ||
      item?.id ||
      null;

    return {
      ok: true,
      waMessageId
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'N8N_NETWORK_ERROR',
      errorMessage: err.message || 'Unable to reach n8n webhook URL.'
    };
  }
}

async function dispatchViaMetaCloudAPI(chat, messagePayload, settings) {
  if (!settings?.phoneNumberId || !settings?.accessToken) {
    return { skipped: true };
  }

  const recipientWaId = chat.waId || normalizePhoneToWaId(chat.phone);
  if (!recipientWaId) {
    return {
      ok: false,
      errorCode: 'INVALID_RECIPIENT',
      errorMessage: 'Customer WhatsApp phone number is missing or invalid.'
    };
  }

  const version = settings.apiVersion || 'v21.0';
  const endpoint = `https://graph.facebook.com/${version}/${settings.phoneNumberId}/messages`;

  let body;
  if (messagePayload.mediaType === 'template' && messagePayload.templateName) {
    const rawParams = messagePayload.templateParams;
    let components = [];
    if (Array.isArray(rawParams)) {
      components = rawParams;
    } else if (rawParams && typeof rawParams === 'object') {
      if (Array.isArray(rawParams.components)) {
        components = rawParams.components;
      } else {
        const hType = String(rawParams.headerType || 'NONE').toUpperCase();
        const hMediaUrl = String(rawParams.headerMediaUrl || '').trim();
        if (
          (hType === 'IMAGE' || hType === 'VIDEO' || hType === 'DOCUMENT') &&
          /^https?:\/\//i.test(hMediaUrl)
        ) {
          const lower = hType.toLowerCase();
          components.push({
            type: 'header',
            parameters: [{ type: lower, [lower]: { link: hMediaUrl } }]
          });
        }
        const bodyVals = Array.isArray(rawParams.bodyValues) ? rawParams.bodyValues : [];
        if (bodyVals.length > 0) {
          components.push({
            type: 'body',
            parameters: bodyVals.map((val) => {
              const resolved = String(val ?? '')
                .replace(/\{\{member_name\}\}|\{\{customer_name\}\}/gi, chat.name || 'Customer')
                .trim();
              return { type: 'text', text: resolved || 'Customer' };
            })
          });
        }
      }
    }

    body = {
      messaging_product: 'whatsapp',
      to: recipientWaId,
      type: 'template',
      template: {
        name: messagePayload.templateName,
        language: { code: messagePayload.templateLanguage || 'en' },
        ...(components.length > 0 ? { components } : {})
      }
    };
  } else if (
    (messagePayload.mediaType === 'image' ||
      messagePayload.mediaType === 'video' ||
      messagePayload.mediaType === 'document' ||
      messagePayload.mediaType === 'audio') &&
    messagePayload.mediaUrl &&
    /^https?:\/\//i.test(messagePayload.mediaUrl)
  ) {
    const mediaObj = { link: messagePayload.mediaUrl };
    if (messagePayload.text && messagePayload.mediaType !== 'audio') {
      mediaObj.caption = messagePayload.text;
    }
    if (messagePayload.fileName && messagePayload.mediaType === 'document') {
      mediaObj.filename = messagePayload.fileName;
    }
    body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipientWaId,
      type: messagePayload.mediaType,
      [messagePayload.mediaType]: mediaObj
    };
  } else {
    body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipientWaId,
      type: 'text',
      text: {
        preview_url: true,
        body: messagePayload.text || `[${(messagePayload.mediaType || 'text').toUpperCase()}]`
      }
    };
  }

  if (messagePayload.replyTo?.waMessageId) {
    body.context = { message_id: messagePayload.replyTo.waMessageId };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        ok: false,
        errorCode: String(data?.error?.code || response.status),
        errorMessage: data?.error?.message || 'Meta WhatsApp API request failed.'
      };
    }

    return {
      ok: true,
      waMessageId: data?.messages?.[0]?.id || null
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage: err.message || 'Unable to reach Meta Graph API.'
    };
  }
}

async function dispatchReactionViaMetaCloudAPI(chat, targetWaMessageId, emoji, settings) {
  if (!settings?.phoneNumberId || !settings?.accessToken) {
    return { skipped: true };
  }

  const recipientWaId = chat.waId || normalizePhoneToWaId(chat.phone);
  if (!recipientWaId || !targetWaMessageId) {
    return {
      ok: false,
      errorMessage: !targetWaMessageId
        ? 'Original message does not have a WhatsApp message ID yet.'
        : 'Customer WhatsApp phone number is missing.'
    };
  }

  const version = settings.apiVersion || 'v21.0';
  const endpoint = `https://graph.facebook.com/${version}/${settings.phoneNumberId}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipientWaId,
        type: 'reaction',
        reaction: {
          message_id: targetWaMessageId,
          emoji: emoji || ''
        }
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        ok: false,
        errorMessage: data?.error?.message || `Meta reaction API failed (${response.status}).`
      };
    }

    return {
      ok: true,
      waMessageId: data?.messages?.[0]?.id || null
    };
  } catch (err) {
    return {
      ok: false,
      errorMessage: err.message || 'Unable to reach Meta Graph API for reaction.'
    };
  }
}

async function dispatchReactionViaN8nWebhook(chat, targetWaMessageId, emoji, settings) {
  const isEdgeWebhookUrl = Boolean(settings?.webhookUrl?.includes('/functions/v1/'));
  if (!settings?.webhookUrl || isEdgeWebhookUrl || !/^https?:\/\//i.test(settings.webhookUrl)) {
    return { skipped: true };
  }

  try {
    const response = await fetch(settings.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        event: 'outbound_reaction',
        chatId: chat.id,
        waId: chat.waId || normalizePhoneToWaId(chat.phone),
        phone: chat.phone,
        targetWaMessageId,
        emoji: emoji || '',
        metaConfig: {
          phoneNumberId: settings.phoneNumberId || '',
          wabaId: settings.wabaId || '',
          apiVersion: settings.apiVersion || 'v21.0'
        },
        timestamp: new Date().toISOString()
      })
    });
    if (!response.ok) {
      return { ok: false, errorMessage: `n8n HTTP ${response.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, errorMessage: err.message || 'Unable to reach n8n webhook URL.' };
  }
}

export async function testMetaConnection(overrideSettings = null) {
  const settings = overrideSettings || getWhatsAppSettings();
  if (!settings?.phoneNumberId || !settings?.accessToken) {
    throw new Error('Please enter both Phone Number ID and Meta Access Token first.');
  }

  const version = settings.apiVersion || 'v21.0';
  const endpoint = `https://graph.facebook.com/${version}/${settings.phoneNumberId}?fields=verified_name,display_phone_number,quality_rating,account_mode,webhook_configuration`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${settings.accessToken}`
    }
  });

  const data = await response.json();
  if (!response.ok) {
    await saveWhatsAppSettings({ ...settings, syncStatus: 'Error' });
    throw new Error(data?.error?.message || 'Meta Cloud API connection verification failed.');
  }

  const updated = await saveWhatsAppSettings({
    ...settings,
    phoneNumber: data.display_phone_number || settings.phoneNumber,
    businessName: data.verified_name || settings.businessName,
    syncStatus: 'Connected'
  });

  // Ensure WABA is subscribed to the Meta App so incoming messages & ticks reach our webhook
  let wabaSubscribed = false;
  let wabaSubscribeMessage = '';
  let subscribedAppName = '';
  if (settings.wabaId) {
    try {
      const subRes = await fetch(
        `https://graph.facebook.com/${version}/${settings.wabaId}/subscribed_apps`,
        { headers: { Authorization: `Bearer ${settings.accessToken}` } }
      );
      const subData = await subRes.json();
      if (Array.isArray(subData?.data) && subData.data.length > 0) {
        wabaSubscribed = true;
        subscribedAppName = subData.data[0]?.whatsapp_business_api_data?.name || '';
      } else {
        const postSubRes = await fetch(
          `https://graph.facebook.com/${version}/${settings.wabaId}/subscribed_apps`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${settings.accessToken}` }
          }
        );
        const postSubData = await postSubRes.json();
        wabaSubscribed = Boolean(postSubRes.ok && postSubData?.success);
        if (!wabaSubscribed) {
          wabaSubscribeMessage =
            postSubData?.error?.message || 'Could not auto-subscribe WABA to Meta App.';
        }
      }
    } catch (err) {
      wabaSubscribeMessage = err.message || 'Failed to verify WABA webhook subscription.';
    }
  }

  return {
    verifiedName: data.verified_name,
    displayPhoneNumber: data.display_phone_number,
    qualityRating: data.quality_rating,
    accountMode: data.account_mode || '',
    registeredWebhookUrl: data.webhook_configuration?.application || '',
    subscribedAppName,
    wabaSubscribed,
    wabaSubscribeMessage,
    settings: updated
  };
}

// -------------------------------------------------------------
// Chats Query & Messaging Operations
// -------------------------------------------------------------

export function getWhatsAppChats() {
  initWhatsAppSeedData();
  return getWAData(WHATSAPP_KEYS.CHATS, []);
}

export function getWhatsAppChatById(chatId) {
  const chats = getWhatsAppChats();
  return chats.find((c) => c.id === chatId) || null;
}

export async function createOrOpenWhatsAppChat({
  name,
  phone,
  company = '',
  tags = [],
  erpData = {},
  assignedTo = 'Unassigned',
  assignedToId = null
}) {
  const waId = normalizePhoneToWaId(phone);
  if (!waId) throw new Error('Valid WhatsApp phone number is required.');

  const chats = getWhatsAppChats();
  const existing = chats.find(
    (c) => normalizePhoneToWaId(c.waId || c.phone) === waId
  );
  if (existing) return existing;

  const displayPhone = String(phone).trim().startsWith('+')
    ? String(phone).trim()
    : `+${waId}`;
  const cleanName = (name || displayPhone).trim();
  const newChatId = generateUUID();

  const optimisticChat = {
    id: newChatId,
    waId,
    phone: displayPhone,
    name: cleanName,
    company: company.trim() || 'WhatsApp Contact',
    avatar: buildDefaultAvatar(cleanName),
    status: 'open',
    assignedToId: isValidUUID(assignedToId) ? assignedToId : null,
    assignedTo,
    unreadCount: 0,
    lastMessage: '',
    lastMessageTime: new Date().toISOString(),
    lastCustomerMessageAt: null,
    tags: Array.isArray(tags) ? tags : [],
    erpData: erpData || {},
    messages: []
  };

  setWAData(WHATSAPP_KEYS.CHATS, [optimisticChat, ...chats]);

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('whatsapp_chats')
        .upsert(
          {
            id: newChatId,
            wa_id: waId,
            phone: displayPhone,
            customer_name: cleanName,
            company: optimisticChat.company,
            avatar_url: optimisticChat.avatar,
            status: 'open',
            assigned_to_id: optimisticChat.assignedToId,
            assigned_to_name: assignedTo,
            unread_count: 0,
            tags: optimisticChat.tags,
            erp_data: optimisticChat.erpData
          },
          { onConflict: 'wa_id' }
        )
        .select()
        .single();

      if (!error && data) {
        const synced = normalizeChatRow(data, []);
        const current = getWhatsAppChats().filter(
          (c) => c.id !== newChatId && c.id !== synced.id
        );
        setWAData(WHATSAPP_KEYS.CHATS, [synced, ...current]);
        return synced;
      }
    } catch (err) {
      console.warn('[whatsappStorageService] createOrOpenWhatsAppChat Supabase error:', err);
    }
  }

  return optimisticChat;
}

export async function sendWhatsAppMessage(chatId, messagePayload) {
  const chats = getWhatsAppChats();
  const targetIndex = chats.findIndex((c) => c.id === chatId);
  if (targetIndex === -1) return null;

  const targetChat = { ...chats[targetIndex] };
  const newMsgId = generateUUID();
  const nowIso = new Date().toISOString();
  const settings = getWhatsAppSettings();
  const isEdgeWebhookUrl = Boolean(settings?.webhookUrl?.includes('/functions/v1/'));
  const hasMetaCredentials = Boolean(settings?.phoneNumberId && settings?.accessToken);
  // Manual messages send directly via Meta Cloud API whenever credentials exist (freeing webhookUrl for n8n Chatbot)
  const useN8nOutbound = Boolean(
    !hasMetaCredentials &&
      settings?.webhookUrl &&
      /^https?:\/\//i.test(settings.webhookUrl) &&
      !isEdgeWebhookUrl
  );
  const willDispatchExternally = useN8nOutbound || hasMetaCredentials;

  const newMsg = {
    id: newMsgId,
    chatId,
    waMessageId: null,
    direction: 'outbound',
    sender: 'agent',
    senderId: isValidUUID(messagePayload.senderId) ? messagePayload.senderId : null,
    senderName: messagePayload.senderName || 'Administrator',
    text: messagePayload.text || '',
    mediaType: messagePayload.mediaType || 'text',
    mediaUrl: messagePayload.mediaUrl || null,
    fileName: messagePayload.fileName || null,
    fileSize: messagePayload.fileSize || null,
    templateName: messagePayload.templateName || null,
    templateParams: messagePayload.templateParams || null,
    replyToId: isValidUUID(messagePayload.replyTo?.id) ? messagePayload.replyTo.id : null,
    replyTo: messagePayload.replyTo || null,
    isForwarded: Boolean(messagePayload.isForwarded),
    timestamp: nowIso,
    status: willDispatchExternally ? 'pending' : 'sent',
    errorCode: null,
    errorMessage: null,
    reactions: []
  };

  targetChat.messages = [...(targetChat.messages || []), newMsg];
  targetChat.lastMessage = newMsg.text || `[${newMsg.mediaType.toUpperCase()}]`;
  targetChat.lastMessageTime = nowIso;

  chats[targetIndex] = targetChat;
  setWAData(WHATSAPP_KEYS.CHATS, chats);
  rememberNotifiedId(msgId);
  emitIncomingWhatsAppNotification(targetChat, replyMsg);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await supabase.from('whatsapp_messages').insert({
        id: newMsgId,
        chat_id: chatId,
        direction: 'outbound',
        sender: 'agent',
        sender_id: newMsg.senderId,
        sender_name: newMsg.senderName,
        message_text: newMsg.text,
        media_type: newMsg.mediaType,
        media_url: newMsg.mediaUrl,
        file_name: newMsg.fileName,
        file_size: newMsg.fileSize,
        template_name: newMsg.templateName,
        template_params: newMsg.templateParams,
        reply_to_message_id: newMsg.replyToId,
        reply_to_wamid: messagePayload.replyTo?.waMessageId || null,
        is_forwarded: newMsg.isForwarded,
        status: newMsg.status
      });
    } catch (err) {
      console.warn('[whatsappStorageService] Failed to insert message in Supabase:', err);
    }
  }

  // Send via n8n Webhook first if configured, else direct Meta Official Cloud API
  if (willDispatchExternally) {
    let dispatchResult;
    let groupDeliverySummary = null;

    if (targetChat.isGroup) {
      const members = Array.isArray(targetChat.groupMembers) ? targetChat.groupMembers : [];
      if (members.length === 0) {
        dispatchResult = {
          ok: false,
          errorCode: 'EMPTY_GROUP',
          errorMessage: 'Add at least 1 member to this group before sending.'
        };
      } else {
        let sentCount = 0;
        let failedCount = 0;
        let firstErr = null;
        let firstWamid = null;
        const memberResults = [];

        // Send clean message body (only prefix group name if explicitly requested via includeGroupHeader)
        const rawText = messagePayload.text || '';
        const shouldPrefixGroup =
          Boolean(messagePayload.includeGroupHeader) &&
          messagePayload.mediaType !== 'template' &&
          rawText.trim() &&
          !rawText.startsWith(`*${targetChat.name}*`);
        const groupPayload = shouldPrefixGroup
          ? { ...messagePayload, text: `*${targetChat.name}*\n${rawText}` }
          : messagePayload;

        for (const member of members) {
          const memberWaId = member.waId || normalizePhoneToWaId(member.phone);
          const memberTarget = {
            ...targetChat,
            waId: memberWaId,
            phone: member.phone,
            name: member.name
          };
          const res = useN8nOutbound
            ? await dispatchViaN8nWebhook(memberTarget, groupPayload, newMsgId, settings)
            : await dispatchViaMetaCloudAPI(memberTarget, groupPayload, settings);

          if (res?.ok) {
            sentCount += 1;
            if (!firstWamid && res.waMessageId) firstWamid = res.waMessageId;
            memberResults.push({
              name: member.name || member.phone,
              waId: memberWaId,
              phone: member.phone,
              waMessageId: res.waMessageId || null,
              status: 'sent',
              errorCode: null,
              errorMessage: null
            });
          } else if (!res?.skipped) {
            failedCount += 1;
            if (!firstErr && res?.errorMessage) {
              firstErr = `${member.name || member.phone}: ${res.errorMessage}`;
            }
            memberResults.push({
              name: member.name || member.phone,
              waId: memberWaId,
              phone: member.phone,
              waMessageId: null,
              status: 'failed',
              errorCode: res?.errorCode || null,
              errorMessage: res?.errorMessage || 'Failed to send'
            });
          }
        }

        groupDeliverySummary = {
          sentCount,
          deliveredCount: 0,
          readCount: 0,
          failedCount,
          totalCount: members.length,
          members: memberResults
        };

        dispatchResult = {
          ok: sentCount > 0,
          waMessageId: firstWamid,
          errorCode: sentCount === 0 ? 'GROUP_SEND_FAILED' : failedCount > 0 ? 'PARTIAL_FAIL' : null,
          errorMessage:
            failedCount > 0
              ? `Sent ${sentCount}/${members.length}. Failed: ${firstErr || 'Check 24h template rule'}`
              : null
        };
      }
    } else {
      dispatchResult = useN8nOutbound
        ? await dispatchViaN8nWebhook(targetChat, messagePayload, newMsgId, settings)
        : await dispatchViaMetaCloudAPI(targetChat, messagePayload, settings);
    }

    if (!dispatchResult.skipped) {
      const nextStatus = dispatchResult.ok ? 'sent' : 'failed';
      const nextTemplateParams = groupDeliverySummary
        ? { ...(newMsg.templateParams || {}), groupDelivery: groupDeliverySummary }
        : newMsg.templateParams;

      const updatedChats = getWhatsAppChats().map((c) => {
        if (c.id !== chatId) return c;
        return {
          ...c,
          messages: (c.messages || []).map((m) =>
            m.id === newMsgId
              ? {
                  ...m,
                  status: nextStatus,
                  waMessageId: dispatchResult.waMessageId || m.waMessageId,
                  templateParams: nextTemplateParams,
                  errorCode: dispatchResult.errorCode || null,
                  errorMessage: dispatchResult.errorMessage || null
                }
              : m
          )
        };
      });
      setWAData(WHATSAPP_KEYS.CHATS, updatedChats);

      if (isSupabaseConfigured && isValidUUID(newMsgId)) {
        await supabase
          .from('whatsapp_messages')
          .update({
            status: nextStatus,
            wa_message_id: dispatchResult.waMessageId || null,
            template_params: nextTemplateParams,
            error_code: dispatchResult.errorCode || null,
            error_message: dispatchResult.errorMessage || null,
            updated_at: new Date().toISOString()
          })
          .eq('id', newMsgId);
      }

      newMsg.status = nextStatus;
      newMsg.waMessageId = dispatchResult.waMessageId || null;
      newMsg.templateParams = nextTemplateParams;
      newMsg.errorMessage = dispatchResult.errorMessage || null;
    }
  }

  return newMsg;
}

export async function fetchWhatsAppBusinessProfile(overrideSettings = null) {
  const settings = overrideSettings || getWhatsAppSettings();
  if (!settings?.phoneNumberId || !settings?.accessToken) {
    return {
      connected: false,
      verifiedName: settings?.businessName || 'Processly Business',
      displayPhoneNumber: settings?.phoneNumber || '',
      qualityRating: '',
      status: settings?.syncStatus || 'Disconnected',
      profilePictureUrl: '',
      about: '',
      description: '',
      address: '',
      email: '',
      websites: [],
      vertical: ''
    };
  }

  const version = settings.apiVersion || 'v21.0';
  const headers = { Authorization: `Bearer ${settings.accessToken}` };

  try {
    const [phoneRes, profileRes] = await Promise.all([
      fetch(
        `https://graph.facebook.com/${version}/${settings.phoneNumberId}?fields=verified_name,display_phone_number,quality_rating,status,name_status`,
        { headers }
      ),
      fetch(
        `https://graph.facebook.com/${version}/${settings.phoneNumberId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
        { headers }
      )
    ]);

    const phoneJson = await phoneRes.json();
    const profileJson = await profileRes.json();
    const p = Array.isArray(profileJson?.data) ? profileJson.data[0] || {} : {};

    return {
      connected: phoneRes.ok,
      verifiedName: phoneJson?.verified_name || settings.businessName || 'WhatsApp Business',
      displayPhoneNumber: phoneJson?.display_phone_number || settings.phoneNumber || '',
      qualityRating: phoneJson?.quality_rating || '',
      status: phoneJson?.status || 'CONNECTED',
      nameStatus: phoneJson?.name_status || '',
      profilePictureUrl: p.profile_picture_url || '',
      about: p.about || '',
      description: p.description || '',
      address: p.address || '',
      email: p.email || '',
      websites: Array.isArray(p.websites) ? p.websites : [],
      vertical: p.vertical || ''
    };
  } catch (err) {
    console.warn('[whatsappStorageService] fetchWhatsAppBusinessProfile failed:', err);
    return {
      connected: false,
      verifiedName: settings.businessName || 'WhatsApp Business',
      displayPhoneNumber: settings.phoneNumber || '',
      profilePictureUrl: '',
      about: '',
      description: '',
      address: '',
      email: '',
      websites: [],
      vertical: ''
    };
  }
}

export async function updateWhatsAppBusinessProfile(profilePayload, overrideSettings = null) {
  const settings = overrideSettings || getWhatsAppSettings();
  if (!settings?.phoneNumberId || !settings?.accessToken) {
    throw new Error('Connect Meta Cloud API first in WhatsApp Settings.');
  }

  const version = settings.apiVersion || 'v21.0';
  const body = {
    messaging_product: 'whatsapp',
    about: profilePayload.about || undefined,
    address: profilePayload.address || undefined,
    description: profilePayload.description || undefined,
    email: profilePayload.email || undefined,
    vertical: profilePayload.vertical || undefined,
    websites: Array.isArray(profilePayload.websites)
      ? profilePayload.websites.filter(Boolean).slice(0, 2)
      : undefined
  };

  const res = await fetch(
    `https://graph.facebook.com/${version}/${settings.phoneNumberId}/whatsapp_business_profile`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Unable to update WhatsApp Business Profile.');
  }
  return true;
}

async function compressAvatarToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(reader.result);
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || maxDim) * scale));
        const height = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function updateWhatsAppContactProfile(chatId, { name, about, avatarFile } = {}) {
  const chats = getWhatsAppChats();
  const target = chats.find((c) => c.id === chatId);
  if (!target) throw new Error('Chat not found.');

  let nextAvatar = target.avatar;
  if (avatarFile) {
    try {
      const uploaded = await uploadWhatsAppMedia(avatarFile, chatId);
      if (uploaded?.publicUrl) nextAvatar = uploaded.publicUrl;
    } catch {
      // Fallback to compressed Data URL in whatsapp_chats.avatar_url if Storage bucket is missing
      nextAvatar = await compressAvatarToDataUrl(avatarFile);
    }
  }

  const nextName = (name ?? target.name).trim() || target.name;
  const nextAbout = about !== undefined ? about : target.about || '';
  const nextErpData = {
    ...(target.erpData || {}),
    ...(target.isGroup ? { description: nextAbout } : { about: nextAbout })
  };

  const updatedChats = chats.map((c) =>
    c.id === chatId
      ? {
          ...c,
          name: nextName,
          avatar: nextAvatar,
          about: nextAbout,
          groupDescription: target.isGroup ? nextAbout : c.groupDescription,
          company: target.isGroup ? nextAbout || c.company : c.company,
          erpData: nextErpData
        }
      : c
  );
  setWAData(WHATSAPP_KEYS.CHATS, updatedChats);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await supabase
        .from('whatsapp_chats')
        .update({
          customer_name: nextName,
          avatar_url: nextAvatar,
          ...(target.isGroup && nextAbout ? { company: nextAbout } : {}),
          erp_data: nextErpData,
          updated_at: new Date().toISOString()
        })
        .eq('id', chatId);
    } catch (err) {
      console.warn('[whatsappStorageService] updateWhatsAppContactProfile error:', err);
    }
  }

  return updatedChats.find((c) => c.id === chatId);
}

export async function createWhatsAppGroup({ name, description = '', members = [], createdBy = 'Admin' }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Group name is required.');

  const dedupedMembers = [];
  const seen = new Set();
  for (const m of members) {
    const waId = m.waId || normalizePhoneToWaId(m.phone);
    if (!waId || seen.has(waId)) continue;
    seen.add(waId);
    dedupedMembers.push({
      chatId: m.chatId || null,
      waId,
      name: m.name || `+${waId}`,
      phone: m.phone || `+${waId}`,
      avatar: m.avatar || buildDefaultAvatar(m.name || `+${waId}`)
    });
  }

  if (dedupedMembers.length === 0) {
    throw new Error('Select at least 1 member for the group.');
  }

  const nowIso = new Date().toISOString();
  const groupId = generateUUID();
  const groupWaId = `group_${Date.now()}`;
  const cleanDesc = String(description || '').trim();
  const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=0d9488&color=ffffff&bold=true`;
  const erpData = {
    isGroup: true,
    description: cleanDesc,
    members: dedupedMembers,
    createdBy,
    createdAt: nowIso
  };

  const optimisticGroup = {
    id: groupId,
    waId: groupWaId,
    phone: `Group • ${dedupedMembers.length} members`,
    name: cleanName,
    company: cleanDesc || `WhatsApp Group • ${dedupedMembers.length} members`,
    avatar,
    status: 'open',
    assignedToId: null,
    assignedTo: 'Unassigned',
    unreadCount: 0,
    lastMessage: `Group created with ${dedupedMembers.length} members`,
    lastMessageTime: nowIso,
    lastCustomerMessageAt: nowIso,
    tags: ['Group'],
    erpData,
    isGroup: true,
    groupDescription: cleanDesc,
    groupMembers: dedupedMembers,
    about: cleanDesc,
    messages: []
  };

  const chats = getWhatsAppChats();
  setWAData(WHATSAPP_KEYS.CHATS, [optimisticGroup, ...chats]);

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('whatsapp_chats')
        .insert({
          id: groupId,
          wa_id: groupWaId,
          phone: optimisticGroup.phone,
          customer_name: cleanName,
          company: optimisticGroup.company,
          avatar_url: avatar,
          status: 'open',
          unread_count: 0,
          last_message: optimisticGroup.lastMessage,
          last_message_time: nowIso,
          tags: ['Group'],
          erp_data: erpData
        })
        .select()
        .single();

      if (!error && data) {
        const synced = normalizeChatRow(data, []);
        const remaining = getWhatsAppChats().filter((c) => c.id !== groupId && c.id !== synced.id);
        setWAData(WHATSAPP_KEYS.CHATS, [synced, ...remaining]);
        return synced;
      }
    } catch (err) {
      console.warn('[whatsappStorageService] createWhatsAppGroup error:', err);
    }
  }

  return optimisticGroup;
}

export async function updateWhatsAppGroupMembers(groupChatId, nextMembers = []) {
  const chats = getWhatsAppChats();
  const target = chats.find((c) => c.id === groupChatId && c.isGroup);
  if (!target) return null;

  const deduped = [];
  const seen = new Set();
  for (const m of nextMembers) {
    const waId = m.waId || normalizePhoneToWaId(m.phone);
    if (!waId || seen.has(waId)) continue;
    seen.add(waId);
    deduped.push({
      chatId: m.chatId || null,
      waId,
      name: m.name || `+${waId}`,
      phone: m.phone || `+${waId}`,
      avatar: m.avatar || buildDefaultAvatar(m.name || `+${waId}`)
    });
  }

  const nextPhone = `Group • ${deduped.length} members`;
  const nextErpData = {
    ...(target.erpData || {}),
    isGroup: true,
    members: deduped
  };
  const nextCompany = target.groupDescription || `WhatsApp Group • ${deduped.length} members`;

  const updatedChats = chats.map((c) =>
    c.id === groupChatId
      ? {
          ...c,
          phone: nextPhone,
          company: nextCompany,
          groupMembers: deduped,
          erpData: nextErpData
        }
      : c
  );
  setWAData(WHATSAPP_KEYS.CHATS, updatedChats);

  if (isSupabaseConfigured && isValidUUID(groupChatId)) {
    try {
      await supabase
        .from('whatsapp_chats')
        .update({
          phone: nextPhone,
          company: nextCompany,
          erp_data: nextErpData,
          updated_at: new Date().toISOString()
        })
        .eq('id', groupChatId);
    } catch (err) {
      console.warn('[whatsappStorageService] updateWhatsAppGroupMembers error:', err);
    }
  }

  return updatedChats.find((c) => c.id === groupChatId);
}

export async function addContactToWhatsAppGroup(groupChatId, contactChat) {
  const chats = getWhatsAppChats();
  const group = chats.find((c) => c.id === groupChatId && c.isGroup);
  if (!group || !contactChat) return null;

  const waId = contactChat.waId || normalizePhoneToWaId(contactChat.phone);
  const existing = group.groupMembers || [];
  if (existing.some((m) => m.waId === waId)) return group;

  return updateWhatsAppGroupMembers(groupChatId, [
    ...existing,
    {
      chatId: contactChat.id,
      waId,
      name: contactChat.name,
      phone: contactChat.phone,
      avatar: contactChat.avatar
    }
  ]);
}

export async function removeContactFromWhatsAppGroup(groupChatId, memberWaId) {
  const chats = getWhatsAppChats();
  const group = chats.find((c) => c.id === groupChatId && c.isGroup);
  if (!group) return null;

  const filtered = (group.groupMembers || []).filter((m) => m.waId !== memberWaId);
  return updateWhatsAppGroupMembers(groupChatId, filtered);
}

export async function simulateCustomerReply(chatId, replyText = 'Thank you! Got your message.') {
  const chats = getWhatsAppChats();
  const targetIndex = chats.findIndex((c) => c.id === chatId);
  if (targetIndex === -1) return;

  const targetChat = { ...chats[targetIndex] };
  const msgId = generateUUID();
  const nowIso = new Date().toISOString();

  const replyMsg = {
    id: msgId,
    chatId,
    direction: 'inbound',
    sender: 'customer',
    senderName: targetChat.name,
    text: replyText,
    mediaType: 'text',
    timestamp: nowIso,
    status: 'delivered',
    reactions: []
  };

  targetChat.messages = [...(targetChat.messages || []), replyMsg];
  targetChat.lastMessage = replyText;
  targetChat.lastMessageTime = nowIso;
  targetChat.lastCustomerMessageAt = nowIso;
  targetChat.unreadCount = (targetChat.unreadCount || 0) + 1;
  targetChat.status = 'open';

  chats[targetIndex] = targetChat;
  setWAData(WHATSAPP_KEYS.CHATS, chats);
  rememberNotifiedId(msgId);
  emitIncomingWhatsAppNotification(targetChat, replyMsg);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await supabase.from('whatsapp_messages').insert({
        id: msgId,
        chat_id: chatId,
        direction: 'inbound',
        sender: 'customer',
        sender_name: targetChat.name,
        message_text: replyText,
        media_type: 'text',
        status: 'delivered'
      });

      await supabase.from('whatsapp_webhook_logs').insert({
        event_type: 'message',
        phone_number_id: getWhatsAppSettings()?.phoneNumberId || 'simulator',
        payload: {
          simulated: true,
          chat_id: chatId,
          from: targetChat.waId || targetChat.phone,
          text: replyText
        },
        processed: true
      });
    } catch (err) {
      console.warn('[whatsappStorageService] simulateCustomerReply Supabase error:', err);
    }
  }
}

export async function markChatAsRead(chatId) {
  const chats = getWhatsAppChats();
  const target = chats.find((c) => c.id === chatId);
  if (!target || target.unreadCount === 0) return;

  const updated = chats.map((c) => {
    if (c.id === chatId && c.unreadCount > 0) {
      return {
        ...c,
        unreadCount: 0,
        messages: (c.messages || []).map((m) =>
          m.sender === 'customer' ? { ...m, status: 'read' } : m
        )
      };
    }
    return c;
  });
  setWAData(WHATSAPP_KEYS.CHATS, updated);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await Promise.all([
        supabase
          .from('whatsapp_chats')
          .update({ unread_count: 0, updated_at: new Date().toISOString() })
          .eq('id', chatId),
        supabase
          .from('whatsapp_messages')
          .update({ status: 'read', updated_at: new Date().toISOString() })
          .eq('chat_id', chatId)
          .eq('sender', 'customer')
          .neq('status', 'read')
      ]);
    } catch (err) {
      console.warn('[whatsappStorageService] markChatAsRead Supabase error:', err);
    }
  }
}

export async function addMessageReaction(chatId, messageId, emoji) {
  const chats = getWhatsAppChats();
  const targetChat = chats.find((c) => c.id === chatId);
  const targetMsg = targetChat?.messages?.find((m) => m.id === messageId);
  if (!targetChat || !targetMsg) {
    return { ok: false, errorMessage: 'Message not found.' };
  }

  const previousReactions = Array.isArray(targetMsg.reactions) ? targetMsg.reactions : [];
  const hasTypedAgentEmoji = previousReactions.some(
    (item) => item && typeof item === 'object' && item.by === 'agent' && item.emoji === emoji
  );
  const hasLegacyStringEmoji =
    !previousReactions.some((item) => item && typeof item === 'object' && item.by === 'agent') &&
    previousReactions.some((item) => typeof item === 'string' && item === emoji);
  const isRemoving = hasTypedAgentEmoji || hasLegacyStringEmoji;
  const emojiToSend = isRemoving ? '' : emoji;

  let removedLegacy = false;
  const withoutAgent = previousReactions.filter((item) => {
    if (item && typeof item === 'object' && item.by === 'agent') return false;
    if (isRemoving && !removedLegacy && typeof item === 'string' && item === emoji) {
      removedLegacy = true;
      return false;
    }
    return true;
  });

  const updatedReactions = isRemoving
    ? withoutAgent
    : [...withoutAgent, { emoji, by: 'agent' }];

  const applyReactionsLocally = (reactionsList) => {
    const nextChats = getWhatsAppChats().map((c) => {
      if (c.id !== chatId) return c;
      return {
        ...c,
        messages: (c.messages || []).map((m) =>
          m.id === messageId ? { ...m, reactions: reactionsList } : m
        )
      };
    });
    setWAData(WHATSAPP_KEYS.CHATS, nextChats);
  };

  applyReactionsLocally(updatedReactions);

  let targetWaMessageId = targetMsg.waMessageId || null;
  if (isSupabaseConfigured && isValidUUID(messageId)) {
    try {
      if (!targetWaMessageId) {
        const { data: row } = await supabase
          .from('whatsapp_messages')
          .select('wa_message_id')
          .eq('id', messageId)
          .limit(1);
        targetWaMessageId = Array.isArray(row) ? row[0]?.wa_message_id || null : null;
      }

      await supabase
        .from('whatsapp_messages')
        .update({ reactions: updatedReactions, updated_at: new Date().toISOString() })
        .eq('id', messageId);
    } catch (err) {
      console.warn('[whatsappStorageService] addMessageReaction Supabase error:', err);
    }
  }

  // Dispatch reaction directly via Meta Cloud API when configured
  const settings = getWhatsAppSettings();
  const isEdgeWebhookUrl = Boolean(settings?.webhookUrl?.includes('/functions/v1/'));
  const hasMetaCredentials = Boolean(settings?.phoneNumberId && settings?.accessToken);
  const useN8nOutbound = Boolean(
    !hasMetaCredentials &&
      settings?.webhookUrl &&
      /^https?:\/\//i.test(settings.webhookUrl) &&
      !isEdgeWebhookUrl
  );

  if (useN8nOutbound || hasMetaCredentials) {
    const dispatchRes = useN8nOutbound
      ? await dispatchReactionViaN8nWebhook(targetChat, targetWaMessageId, emojiToSend, settings)
      : await dispatchReactionViaMetaCloudAPI(targetChat, targetWaMessageId, emojiToSend, settings);

    if (!dispatchRes.skipped && !dispatchRes.ok) {
      // Revert local optimistic reaction if Meta rejected it so UI stays accurate
      applyReactionsLocally(previousReactions);
      if (isSupabaseConfigured && isValidUUID(messageId)) {
        await supabase
          .from('whatsapp_messages')
          .update({ reactions: previousReactions, updated_at: new Date().toISOString() })
          .eq('id', messageId);
      }
      return { ok: false, errorMessage: dispatchRes.errorMessage };
    }
  }

  return { ok: true, removed: isRemoving, emoji: emojiToSend };
}

export async function deleteWhatsAppMessage(chatId, messageId) {
  const chats = getWhatsAppChats();
  let newLastMessage = '';
  let newLastTime = null;

  const updated = chats.map((c) => {
    if (c.id !== chatId) return c;
    const filtered = (c.messages || []).filter((m) => m.id !== messageId);
    const last = filtered[filtered.length - 1];
    newLastMessage = last ? last.text || `[${last.mediaType}]` : '';
    newLastTime = last ? last.timestamp : c.lastMessageTime;
    return {
      ...c,
      messages: filtered,
      lastMessage: newLastMessage,
      lastMessageTime: newLastTime
    };
  });
  setWAData(WHATSAPP_KEYS.CHATS, updated);

  if (isSupabaseConfigured && isValidUUID(messageId)) {
    try {
      await supabase.from('whatsapp_messages').delete().eq('id', messageId);
      if (isValidUUID(chatId)) {
        await supabase
          .from('whatsapp_chats')
          .update({
            last_message: newLastMessage,
            last_message_time: newLastTime,
            updated_at: new Date().toISOString()
          })
          .eq('id', chatId);
      }
    } catch (err) {
      console.warn('[whatsappStorageService] deleteWhatsAppMessage Supabase error:', err);
    }
  }
}

export async function assignChatToAgent(chatId, agentName, agentId = null) {
  const chats = getWhatsAppChats();
  const updated = chats.map((c) => {
    if (c.id === chatId) {
      return {
        ...c,
        assignedTo: agentName,
        assignedToId: isValidUUID(agentId) ? agentId : c.assignedToId
      };
    }
    return c;
  });
  setWAData(WHATSAPP_KEYS.CHATS, updated);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await supabase
        .from('whatsapp_chats')
        .update({
          assigned_to_name: agentName,
          assigned_to_id: isValidUUID(agentId) ? agentId : null,
          updated_at: new Date().toISOString()
        })
        .eq('id', chatId);
    } catch (err) {
      console.warn('[whatsappStorageService] assignChatToAgent Supabase error:', err);
    }
  }
}

export async function toggleChatStatus(chatId) {
  const chats = getWhatsAppChats();
  let nextStatus = 'closed';
  const updated = chats.map((c) => {
    if (c.id === chatId) {
      nextStatus = c.status === 'open' ? 'closed' : 'open';
      return { ...c, status: nextStatus };
    }
    return c;
  });
  setWAData(WHATSAPP_KEYS.CHATS, updated);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await supabase
        .from('whatsapp_chats')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', chatId);
    } catch (err) {
      console.warn('[whatsappStorageService] toggleChatStatus Supabase error:', err);
    }
  }
  return nextStatus;
}

export async function forwardWhatsAppMessage(fromChatId, toChatId, messageId) {
  const chats = getWhatsAppChats();
  const sourceChat = chats.find((c) => c.id === fromChatId);
  const targetChat = chats.find((c) => c.id === toChatId);
  if (!sourceChat || !targetChat) return false;

  const msg = (sourceChat.messages || []).find((m) => m.id === messageId);
  if (!msg) return false;

  await sendWhatsAppMessage(toChatId, {
    text: msg.text || '',
    mediaType: msg.mediaType || 'text',
    mediaUrl: msg.mediaUrl,
    fileName: msg.fileName,
    fileSize: msg.fileSize,
    isForwarded: true
  });
  return true;
}

// -------------------------------------------------------------
// Message Templates, Settings & Webhook Logs
// -------------------------------------------------------------

export function getWhatsAppTemplates() {
  initWhatsAppSeedData();
  return getWAData(WHATSAPP_KEYS.TEMPLATES, DEFAULT_TEMPLATES);
}

function sanitizeTemplateButtons(buttons = []) {
  if (!Array.isArray(buttons)) return [];
  return buttons
    .filter((btn) => btn && (btn.text?.trim() || btn.type === 'COPY_CODE'))
    .map((btn) => {
      const type = String(btn.type || 'URL').toUpperCase();
      if (type === 'PHONE_NUMBER') {
        return {
          type: 'PHONE_NUMBER',
          text: String(btn.text || 'Call now').trim(),
          phone_number: String(btn.phone_number || '').trim()
        };
      }
      if (type === 'QUICK_REPLY') {
        return {
          type: 'QUICK_REPLY',
          text: String(btn.text || '').trim()
        };
      }
      if (type === 'COPY_CODE') {
        return {
          type: 'COPY_CODE',
          example: String(btn.example || btn.text || 'CODE10').trim()
        };
      }
      const urlVal = String(btn.url || '').trim();
      const hasVar = /\{\{1\}\}/.test(urlVal);
      return {
        type: 'URL',
        text: String(btn.text || 'Visit website').trim(),
        url: urlVal,
        ...(hasVar
          ? {
              example: Array.isArray(btn.example)
                ? btn.example
                : [String(btn.example || urlVal.replace('{{1}}', 'sample')).trim()]
            }
          : {})
      };
    });
}

async function uploadTemplateMediaHandleToMeta(templateData, settings) {
  const version = settings.apiVersion || 'v21.0';
  let fileBlob = templateData.headerMediaFile || null;
  let fileName = fileBlob?.name || 'template_header';
  let fileType = fileBlob?.type || '';

  if (!fileBlob && /^https?:\/\//i.test(templateData.headerText || '')) {
    try {
      const mediaRes = await fetch(templateData.headerText);
      if (mediaRes.ok) {
        fileBlob = await mediaRes.blob();
        fileType = fileBlob.type || fileType;
      }
    } catch {
      fileBlob = null;
    }
  }

  if (!fileBlob) {
    throw new Error(
      'Media header ko Meta WABA par update karne ke liye please "Upload File" button se local image/video/PDF choose karein (existing Meta URL browser CORS ki wajah se re-upload nahi hota), ya "Submit to Meta WABA" band karke App/Supabase me save karein.'
    );
  }

  if (!fileType) {
    const hType = String(templateData.headerType || '').toUpperCase();
    fileType =
      hType === 'VIDEO' ? 'video/mp4' : hType === 'DOCUMENT' ? 'application/pdf' : 'image/jpeg';
  }

  const appRes = await fetch(`https://graph.facebook.com/${version}/app`, {
    headers: { Authorization: `Bearer ${settings.accessToken}` }
  });
  const appJson = await appRes.json();
  if (!appRes.ok || !appJson?.id) {
    throw new Error(appJson?.error?.message || 'Unable to fetch Meta App ID for media upload.');
  }

  const sessUrl = `https://graph.facebook.com/${version}/${appJson.id}/uploads?file_length=${fileBlob.size}&file_type=${encodeURIComponent(fileType)}&file_name=${encodeURIComponent(fileName)}`;
  const sessRes = await fetch(sessUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.accessToken}` }
  });
  const sessJson = await sessRes.json();
  if (!sessRes.ok || !sessJson?.id) {
    throw new Error(sessJson?.error?.message || 'Meta Resumable Upload session creation failed.');
  }

  const bytes = await fileBlob.arrayBuffer();
  const upRes = await fetch(`https://graph.facebook.com/${version}/${sessJson.id}`, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${settings.accessToken}`,
      file_offset: '0'
    },
    body: bytes
  });
  const upJson = await upRes.json();
  if (!upRes.ok || !upJson?.h) {
    throw new Error(upJson?.error?.message || 'Meta Resumable media upload failed.');
  }
  return upJson.h;
}

async function syncTemplateToMetaWABA(templateData) {
  let settings = getWhatsAppSettings();
  if (!settings?.wabaId || !settings?.accessToken) {
    settings = await syncWhatsAppSettingsFromDB();
  }
  if (!settings?.wabaId || !settings?.accessToken) {
    throw new Error('Meta WABA ID or Access Token missing in WhatsApp Settings.');
  }

  const version = settings.apiVersion || 'v21.0';
  const headerType = String(templateData.headerType || 'NONE').toUpperCase();
  const metaCategory = ['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(
    String(templateData.category || '').toUpperCase()
  )
    ? String(templateData.category).toUpperCase()
    : 'UTILITY';

  const components = [];

  if (headerType === 'TEXT' && templateData.headerText?.trim()) {
    const hdrText = templateData.headerText.trim();
    const hdrVars = extractTemplatePlaceholders(hdrText);
    components.push({
      type: 'HEADER',
      format: 'TEXT',
      text: hdrText,
      ...(hdrVars.length > 0
        ? { example: { header_text: [String(templateData.headerExample || 'Sample').trim()] } }
        : {})
    });
  } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType)) {
    const headerHandle = await uploadTemplateMediaHandleToMeta(templateData, settings);
    components.push({
      type: 'HEADER',
      format: headerType,
      example: { header_handle: [headerHandle] }
    });
  }

  const bodyText = String(templateData.text || '').trim();
  const bodyVars = extractTemplatePlaceholders(bodyText);
  const sampleRow = bodyVars.map((num, idx) =>
    String(templateData.exampleVars?.[idx] || `Sample_${num}`).trim()
  );
  components.push({
    type: 'BODY',
    text: bodyText,
    ...(bodyVars.length > 0 ? { example: { body_text: [sampleRow] } } : {})
  });

  if (templateData.footerText?.trim()) {
    components.push({
      type: 'FOOTER',
      text: templateData.footerText.trim()
    });
  }

  const cleanedButtons = sanitizeTemplateButtons(templateData.buttons);
  if (cleanedButtons.length > 0) {
    components.push({
      type: 'BUTTONS',
      buttons: cleanedButtons
    });
  }

  if (templateData.metaTemplateId) {
    const editRes = await fetch(`https://graph.facebook.com/${version}/${templateData.metaTemplateId}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        category: metaCategory,
        allow_category_change: true,
        components
      })
    });
    const editJson = await editRes.json();
    if (!editRes.ok) {
      throw new Error(
        editJson?.error?.error_user_msg ||
          editJson?.error?.message ||
          `Meta template update failed (${editRes.status})`
      );
    }
    return {
      metaTemplateId: String(templateData.metaTemplateId),
      approvalStatus: 'PENDING',
      category: metaCategory,
      name: templateData.name
    };
  }

  const cleanMetaName = String(templateData.name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleanMetaName) {
    throw new Error('Meta template name me sirf lowercase letters, numbers aur underscore (_) allowed hai.');
  }

  const createRes = await fetch(
    `https://graph.facebook.com/${version}/${settings.wabaId}/message_templates`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: cleanMetaName,
        language: templateData.language || 'en',
        category: metaCategory,
        allow_category_change: true,
        components
      })
    }
  );
  const createJson = await createRes.json();
  if (!createRes.ok) {
    throw new Error(
      createJson?.error?.error_user_msg ||
        createJson?.error?.message ||
        `Meta template creation failed (${createRes.status})`
    );
  }

  return {
    metaTemplateId: createJson?.id ? String(createJson.id) : null,
    approvalStatus: createJson?.status || 'PENDING',
    category: createJson?.category || metaCategory,
    name: cleanMetaName
  };
}

export async function saveWhatsAppTemplate(templateData) {
  const templates = getWhatsAppTemplates();
  const isEditing = Boolean(templateData.id);
  const headerType = String(templateData.headerType || 'NONE').toUpperCase();
  const headerText = headerType === 'NONE' ? '' : String(templateData.headerText || '').trim();
  const cleanedButtons = sanitizeTemplateButtons(templateData.buttons);

  let effectiveName = String(templateData.name || '').trim();
  let effectiveCategory = templateData.category || 'UTILITY';
  let effectiveMetaId = templateData.metaTemplateId || null;
  let effectiveStatus = templateData.approvalStatus || 'APPROVED';

  if (templateData.syncToMeta) {
    const metaResult = await syncTemplateToMetaWABA(templateData);
    effectiveMetaId = metaResult.metaTemplateId || effectiveMetaId;
    effectiveStatus = metaResult.approvalStatus || 'PENDING';
    effectiveCategory = metaResult.category || effectiveCategory;
    if (metaResult.name) effectiveName = metaResult.name;
  }

  const language = templateData.language || 'en';
  const templateCode =
    templateData.templateCode ||
    (effectiveMetaId ? `META_${effectiveName}_${language}` : null) ||
    (isEditing && !isValidUUID(templateData.id) ? templateData.id : null) ||
    `TPL-${Date.now().toString().slice(-4)}`;

  const metaCategory = ['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(
    String(effectiveCategory).toUpperCase()
  )
    ? String(effectiveCategory).toUpperCase()
    : templateData.metaCategory || 'UTILITY';

  const bodyVars = extractTemplatePlaceholders(templateData.text || '');
  const exampleVars = bodyVars.map((_, idx) => String(templateData.exampleVars?.[idx] || '').trim());
  saveTemplateExamplesToStorage(
    templateCode,
    exampleVars.some(Boolean) ? exampleVars : [],
    headerType === 'TEXT' ? templateData.headerExample || '' : ''
  );

  const localId = isEditing ? templateData.id : generateUUID();
  const normalized = {
    id: localId,
    templateCode,
    metaTemplateId: effectiveMetaId,
    name: effectiveName,
    category: effectiveCategory,
    metaCategory,
    language,
    headerType,
    headerText,
    headerExample: headerType === 'TEXT' ? String(templateData.headerExample || '').trim() : '',
    text: templateData.text || '',
    footerText: String(templateData.footerText || '').trim(),
    buttons: cleanedButtons,
    exampleVars: exampleVars.some(Boolean) ? exampleVars : [],
    preview: templateData.preview || String(templateData.text || '').slice(0, 120),
    approvalStatus: effectiveStatus
  };

  let updatedList;
  if (isEditing) {
    updatedList = templates.map((t) => (t.id === templateData.id ? { ...t, ...normalized } : t));
  } else {
    updatedList = [normalized, ...templates];
  }
  setWAData(WHATSAPP_KEYS.TEMPLATES, updatedList);

  if (isSupabaseConfigured) {
    try {
      const dbPayload = {
        template_code: normalized.templateCode,
        meta_template_id: normalized.metaTemplateId,
        name: normalized.name,
        category: normalized.category,
        meta_category: normalized.metaCategory,
        language: normalized.language,
        header_type: normalized.headerType,
        header_text: normalized.headerText,
        body_text: normalized.text,
        footer_text: normalized.footerText,
        buttons: normalized.buttons,
        preview_text: normalized.preview,
        approval_status: normalized.approvalStatus,
        updated_at: new Date().toISOString()
      };

      let savedRow = null;
      if (isEditing && isValidUUID(templateData.id)) {
        const { data } = await supabase
          .from('whatsapp_templates')
          .update(dbPayload)
          .eq('id', templateData.id)
          .select()
          .single();
        savedRow = data;
      } else {
        const { data } = await supabase
          .from('whatsapp_templates')
          .upsert({ id: localId, ...dbPayload }, { onConflict: 'template_code' })
          .select()
          .single();
        savedRow = data;
      }

      if (savedRow) {
        await syncWhatsAppTemplatesFromDB();
        return getWhatsAppTemplates();
      }
    } catch (err) {
      console.warn('[whatsappStorageService] saveWhatsAppTemplate Supabase error:', err);
    }
  }

  return updatedList;
}

export async function deleteWhatsAppTemplate(templateId) {
  const templates = getWhatsAppTemplates();
  const target = templates.find((t) => t.id === templateId);
  const updated = templates.filter((t) => t.id !== templateId);
  setWAData(WHATSAPP_KEYS.TEMPLATES, updated);

  if (isSupabaseConfigured) {
    try {
      if (isValidUUID(templateId)) {
        await supabase.from('whatsapp_templates').delete().eq('id', templateId);
      } else if (target?.templateCode) {
        await supabase
          .from('whatsapp_templates')
          .delete()
          .eq('template_code', target.templateCode);
      }
    } catch (err) {
      console.warn('[whatsappStorageService] deleteWhatsAppTemplate Supabase error:', err);
    }
  }
  return updated;
}

export function getWhatsAppSettings() {
  initWhatsAppSeedData();
  const cached = getWAData(WHATSAPP_KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
  return {
    ...DEFAULT_SETTINGS,
    ...cached,
    phoneNumberId: cached?.phoneNumberId || DEFAULT_SETTINGS.phoneNumberId,
    wabaId: cached?.wabaId || DEFAULT_SETTINGS.wabaId,
    webhookUrl: cached?.webhookUrl || DEFAULT_SETTINGS.webhookUrl,
    verifyToken: cached?.verifyToken || DEFAULT_SETTINGS.verifyToken,
    apiVersion: cached?.apiVersion || DEFAULT_SETTINGS.apiVersion
  };
}

export async function toggleChatBotPause(chatId, nextPaused) {
  const chats = getWhatsAppChats();
  const target = chats.find((c) => c.id === chatId);
  if (!target) return false;

  const paused = nextPaused !== undefined ? Boolean(nextPaused) : !target.botPaused;
  const nextErpData = { ...(target.erpData || {}), botPaused: paused };

  const updatedChats = chats.map((c) =>
    c.id === chatId ? { ...c, botPaused: paused, erpData: nextErpData } : c
  );
  setWAData(WHATSAPP_KEYS.CHATS, updatedChats);

  if (isSupabaseConfigured && isValidUUID(chatId)) {
    try {
      await supabase
        .from('whatsapp_chats')
        .update({ erp_data: nextErpData, updated_at: new Date().toISOString() })
        .eq('id', chatId);
    } catch (err) {
      console.warn('[whatsappStorageService] toggleChatBotPause Supabase error:', err);
    }
  }
  return paused;
}

export async function testN8nWebhookConnection(overrideSettings = null) {
  const settings = overrideSettings || getWhatsAppSettings();
  if (!settings?.webhookUrl || !/^https?:\/\//i.test(settings.webhookUrl)) {
    throw new Error('Please enter a valid n8n Webhook URL (https://...) first.');
  }
  if (settings.webhookUrl.includes('/functions/v1/')) {
    throw new Error('Please enter your n8n AI Agent Webhook URL (not the Supabase Edge Function URL).');
  }

  const testSession = generateUUID();
  const response = await fetch(settings.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      event: 'chatbot_test',
      message: 'Hello, kya aap WhatsApp chatbot se reply kar sakte hain?',
      chatInput: 'Hello, kya aap WhatsApp chatbot se reply kar sakte hain?',
      query: 'Hello, kya aap WhatsApp chatbot se reply kar sakte hain?',
      sessionId: testSession,
      conversationId: testSession,
      source: 'processly_whatsapp_settings',
      timestamp: new Date().toISOString()
    })
  });

  const rawText = await response.text();
  if (!response.ok) {
    await saveWhatsAppSettings({ ...settings, syncStatus: 'Error' });
    if (response.status === 404 && /not registered|active|Execute workflow/i.test(rawText)) {
      throw new Error(
        'n8n Webhook 404: Workflow abhi Active/Published nahi hai! n8n Editor me top-right toggle se workflow ko Active (Publish) karein, phir dubara test karein.'
      );
    }
    throw new Error(rawText || `n8n webhook returned HTTP ${response.status}`);
  }

  let replyPreview = '';
  try {
    const parsed = JSON.parse(rawText);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    const rawOut = first?.output ?? first?.reply ?? first?.text ?? first?.message ?? '';
    if (typeof rawOut === 'string') {
      try {
        const inner = JSON.parse(rawOut);
        replyPreview = inner?.text || inner?.message || rawOut;
      } catch {
        replyPreview = rawOut;
      }
    } else if (rawOut && typeof rawOut === 'object') {
      replyPreview = rawOut.text || rawOut.message || JSON.stringify(rawOut);
    }
  } catch {
    replyPreview = rawText;
  }

  const saved = await saveWhatsAppSettings({ ...settings, syncStatus: 'Connected' });
  return { ok: true, replyPreview: String(replyPreview || '').slice(0, 180), settings: saved };
}

export async function saveWhatsAppSettings(settingsData) {
  const current = getWhatsAppSettings();
  const nextPhoneId = settingsData.phoneNumberId ?? current.phoneNumberId;
  const nextToken = settingsData.accessToken ?? current.accessToken;
  const nextWebhook = settingsData.webhookUrl ?? current.webhookUrl;
  const hasCreds = Boolean((nextPhoneId && nextToken) || (nextWebhook && /^https?:\/\//i.test(nextWebhook)));
  const nextSyncStatus =
    settingsData.syncStatus || (hasCreds ? 'Connected' : current.syncStatus || 'Disconnected');

  const updated = {
    ...current,
    ...settingsData,
    syncStatus: nextSyncStatus,
    lastSyncTime: new Date().toISOString()
  };
  setWAData(WHATSAPP_KEYS.SETTINGS, updated);

  if (isSupabaseConfigured) {
    try {
      const dbPayload = {
        business_name: updated.businessName || 'Processly ERP',
        phone_number: updated.phoneNumber || null,
        phone_number_id: updated.phoneNumberId || null,
        waba_id: updated.wabaId || null,
        webhook_url: updated.webhookUrl || null,
        verify_token: updated.verifyToken || null,
        access_token: updated.accessToken || null,
        app_secret: updated.appSecret || null,
        api_version: updated.apiVersion || 'v21.0',
        sync_status: updated.syncStatus,
        auto_reply_enabled: Boolean(updated.autoReplyEnabled),
        last_sync_time: updated.lastSyncTime,
        updated_at: new Date().toISOString()
      };

      let targetId = isValidUUID(updated.id) ? updated.id : null;
      if (!targetId) {
        const { data: existingRows } = await supabase
          .from('whatsapp_settings')
          .select('id')
          .order('created_at', { ascending: true })
          .limit(1);
        if (Array.isArray(existingRows) && existingRows[0]?.id) {
          targetId = existingRows[0].id;
        }
      }

      const { data, error } = targetId
        ? await supabase
            .from('whatsapp_settings')
            .update(dbPayload)
            .eq('id', targetId)
            .select()
            .single()
        : await supabase.from('whatsapp_settings').insert(dbPayload).select().single();

      if (!error && data) {
        const normalized = normalizeSettingsRow(data);
        setWAData(WHATSAPP_KEYS.SETTINGS, normalized);
        return normalized;
      }
    } catch (err) {
      console.warn('[whatsappStorageService] saveWhatsAppSettings Supabase error:', err);
    }
  }

  return updated;
}

export async function getWhatsAppWebhookLogs(limit = 15) {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase
      .from('whatsapp_webhook_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (!error && Array.isArray(data)) return data;
  } catch (err) {
    console.warn('[whatsappStorageService] Failed to load webhook logs:', err);
  }
  return [];
}

export async function markAllWhatsAppChatsRead() {
  const chats = getWhatsAppChats();
  const unreadIds = chats.filter((c) => (c.unreadCount || 0) > 0).map((c) => c.id);
  if (unreadIds.length === 0) return;

  const updated = chats.map((c) =>
    (c.unreadCount || 0) > 0
      ? {
          ...c,
          unreadCount: 0,
          messages: (c.messages || []).map((m) =>
            m.sender === 'customer' ? { ...m, status: 'read' } : m
          )
        }
      : c
  );
  setWAData(WHATSAPP_KEYS.CHATS, updated);

  if (isSupabaseConfigured) {
    const validIds = unreadIds.filter(isValidUUID);
    if (validIds.length > 0) {
      try {
        await Promise.all([
          supabase
            .from('whatsapp_chats')
            .update({ unread_count: 0, updated_at: new Date().toISOString() })
            .in('id', validIds),
          supabase
            .from('whatsapp_messages')
            .update({ status: 'read', updated_at: new Date().toISOString() })
            .in('chat_id', validIds)
            .eq('sender', 'customer')
            .neq('status', 'read')
        ]);
      } catch (err) {
        console.warn('[whatsappStorageService] markAllWhatsAppChatsRead Supabase error:', err);
      }
    }
  }
}

// Summary Metrics for Sidebar & Dashboard Badges
export function getWhatsAppSummary() {
  const chats = getWhatsAppChats();
  const unreadChats = chats.filter((c) => (c.unreadCount || 0) > 0);
  const totalUnreadCount = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const openChatsCount = chats.filter((c) => c.status === 'open').length;
  const unassignedChatsCount = chats.filter(
    (c) => !c.assignedTo || c.assignedTo === 'Unassigned'
  ).length;

  return {
    totalChatsCount: chats.length,
    openChatsCount,
    unreadChatsCount: unreadChats.length,
    totalUnreadMessages: totalUnreadCount,
    unassignedChatsCount,
    unreadChats: unreadChats.map((c) => ({
      chatId: c.id,
      name: c.name,
      phone: c.phone,
      avatar: c.avatar,
      unreadCount: c.unreadCount,
      lastMessage: c.lastMessage,
      lastMessageTime: c.lastMessageTime
    }))
  };
}
