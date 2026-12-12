import React, { useState, useEffect } from 'react';
import {
  Settings,
  CheckCircle2,
  Copy,
  Check,
  Globe,
  Radio,
  Save,
  Sparkles,
  Send,
  KeyRound,
  Eye,
  EyeOff,
  RefreshCw,
  AlertCircle,
  Activity,
  Bot
} from 'lucide-react';
import {
  getWhatsAppSettings,
  saveWhatsAppSettings,
  simulateCustomerReply,
  getWhatsAppChats,
  syncWhatsAppSettingsFromDB,
  syncWhatsAppChatsFromDB,
  testMetaConnection,
  testN8nWebhookConnection,
  getWhatsAppWebhookLogs,
  getWhatsAppIncomingWebhookUrl
} from '../../services/whatsappStorageService';

export default function WhatsAppSettingsPage() {
  const [settings, setSettings] = useState(getWhatsAppSettings());
  const [copiedKey, setCopiedKey] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testingN8n, setTestingN8n] = useState(false);
  const [connFeedback, setConnFeedback] = useState({ type: '', message: '' });

  // Simulation & logs state
  const [chats, setChats] = useState([]);
  const [simContactId, setSimContactId] = useState('');
  const [simText, setSimText] = useState('Bhaiya, hamare dispatch ka update bhej dijiye please.');
  const [simFeedback, setSimFeedback] = useState('');
  const [webhookLogs, setWebhookLogs] = useState([]);

  const loadLogs = async () => {
    const logs = await getWhatsAppWebhookLogs(10);
    setWebhookLogs(logs);
  };

  useEffect(() => {
    syncWhatsAppSettingsFromDB().then((synced) => {
      if (synced) setSettings(synced);
    });

    syncWhatsAppChatsFromDB().then((allChats) => {
      setChats(allChats);
      if (allChats.length > 0) setSimContactId(allChats[0].id);
    });

    loadLogs();

    const handleUpdate = () => {
      setSettings(getWhatsAppSettings());
      const latestChats = getWhatsAppChats();
      setChats(latestChats);
    };
    window.addEventListener('whatsapp_storage_update', handleUpdate);
    return () => window.removeEventListener('whatsapp_storage_update', handleUpdate);
  }, []);

  const handleCopy = (key, text) => {
    navigator.clipboard.writeText(text || '');
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2000);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setConnFeedback({ type: '', message: '' });
    try {
      const saved = await saveWhatsAppSettings(settings);
      setSettings(saved);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleTestN8n = async () => {
    setTestingN8n(true);
    setConnFeedback({ type: '', message: '' });
    try {
      const res = await testN8nWebhookConnection(settings);
      setSettings(res.settings);
      setConnFeedback({
        type: 'success',
        message: res.replyPreview
          ? `n8n AI Chatbot connected! Sample reply: "${res.replyPreview}"`
          : 'n8n AI Chatbot Webhook connected and responded successfully!'
      });
    } catch (err) {
      setSettings(getWhatsAppSettings());
      setConnFeedback({
        type: 'error',
        message: err.message || 'Failed to reach n8n Chatbot webhook URL.'
      });
    } finally {
      setTestingN8n(false);
    }
  };

  const handleUseProcesslyN8nUrl = () => {
    const rawEnv = (import.meta.env.VITE_N8N_WEBHOOK_URL || '').trim();
    const prodUrl = rawEnv ? rawEnv.replace('/webhook-test/', '/webhook/') : '';
    if (!prodUrl) return;
    setSettings({ ...settings, webhookUrl: prodUrl });
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnFeedback({ type: '', message: '' });
    try {
      const res = await testMetaConnection(settings);
      setSettings(res.settings);
      const wabaStatusNote = res.wabaSubscribed
        ? ` • WABA Webhook Subscribed ✅${res.subscribedAppName ? ` (${res.subscribedAppName})` : ''}`
        : res.wabaSubscribeMessage
        ? ` • WABA Subscribe Note: ${res.wabaSubscribeMessage}`
        : '';
      const modeNote = res.accountMode ? ` • Mode: ${res.accountMode}` : '';
      const webhookNote = res.registeredWebhookUrl
        ? ` • Registered Webhook: ${res.registeredWebhookUrl}`
        : '';
      setConnFeedback({
        type: 'success',
        message: `Connected to Meta Cloud API! Verified Name: ${res.verifiedName || 'Active'} (${res.displayPhoneNumber || 'Verified'})${modeNote}${wabaStatusNote}${webhookNote}`
      });
    } catch (err) {
      setSettings(getWhatsAppSettings());
      setConnFeedback({
        type: 'error',
        message: err.message || 'Failed to verify Meta Cloud API credentials.'
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleSimulateIncoming = async () => {
    if (!simContactId || !simText.trim()) return;
    await simulateCustomerReply(simContactId, simText.trim());
    setSimFeedback('Simulated message saved to Supabase & delivered to Inbox!');
    loadLogs();
    setTimeout(() => setSimFeedback(''), 3000);
  };

  const isConnected = settings.syncStatus === 'Connected';
  const edgeWebhookCallbackUrl = getWhatsAppIncomingWebhookUrl();

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-md shadow-emerald-500/20">
              <Settings className="w-5 h-5" />
            </div>
            WhatsApp API & Webhook Configuration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Official Meta WhatsApp Cloud API credentials synced with Supabase tables
          </p>
        </div>

        <span
          className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start ${
            isConnected
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              : settings.syncStatus === 'Error'
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isConnected ? 'bg-emerald-500 animate-pulse' : settings.syncStatus === 'Error' ? 'bg-rose-500' : 'bg-slate-400'
            }`}
          />
          Status: {settings.syncStatus || 'Disconnected'}
        </span>
      </div>

      {/* Meta API Integration Architecture Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs relative overflow-hidden">
        <div className="relative z-10 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
              Supabase Realtime + Meta Cloud API Connected
            </span>
          </div>

          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Live Architecture: React UI ⇄ Supabase (`whatsapp_chats` / `whatsapp_messages`) ⇄ Meta Cloud API
          </h3>

          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            Settings, conversations, messages, templates, and webhook logs persist in Supabase PostgreSQL. Outbound messages dispatch directly via Meta Graph API when Phone Number ID & Access Token are saved.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block uppercase">
                Step 1: Supabase Tables
              </span>
              <span className="font-semibold text-slate-800 dark:text-white">Realtime Sync Active</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block uppercase">
                Step 2: Inbound Webhook
              </span>
              <span className="font-semibold text-slate-800 dark:text-white">n8n / Edge Function → DB</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block uppercase">
                Step 3: Meta Official Cloud
              </span>
              <span className="font-semibold text-slate-800 dark:text-white">Graph API {settings.apiVersion || 'v21.0'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
        <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <Globe className="w-4 h-4 text-emerald-600" />
          Meta WhatsApp Cloud API Credentials
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              WhatsApp Business Phone Number
            </label>
            <input
              type="text"
              value={settings.phoneNumber || ''}
              onChange={(e) => setSettings({ ...settings, phoneNumber: e.target.value })}
              placeholder="+91 98200 12345"
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Verified Business Name
            </label>
            <input
              type="text"
              value={settings.businessName || ''}
              onChange={(e) => setSettings({ ...settings, businessName: e.target.value })}
              placeholder="Processly ERP"
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Graph API Version
            </label>
            <select
              value={settings.apiVersion || 'v21.0'}
              onChange={(e) => setSettings({ ...settings, apiVersion: e.target.value })}
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
            >
              <option value="v21.0">v21.0 (Latest)</option>
              <option value="v20.0">v20.0</option>
              <option value="v19.0">v19.0</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Phone Number ID (Meta Graph API)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={settings.phoneNumberId || ''}
                onChange={(e) => setSettings({ ...settings, phoneNumberId: e.target.value })}
                placeholder="e.g. 482910384726192"
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
              <button
                type="button"
                onClick={() => handleCopy('phoneId', settings.phoneNumberId)}
                className="p-2 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copiedKey === 'phoneId' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-400" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              WhatsApp Business Account ID (WABA ID)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={settings.wabaId || ''}
                onChange={(e) => setSettings({ ...settings, wabaId: e.target.value })}
                placeholder="e.g. 193847201938472"
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
              <button
                type="button"
                onClick={() => handleCopy('wabaId', settings.wabaId)}
                className="p-2 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copiedKey === 'wabaId' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-400" />}
              </button>
            </div>
          </div>
        </div>

        <div className="text-xs">
          <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
            Permanent System User Access Token (Meta Cloud API)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type={showToken ? 'text' : 'password'}
              value={settings.accessToken || ''}
              onChange={(e) => setSettings({ ...settings, accessToken: e.target.value })}
              placeholder="EAA..."
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
            />
            <button
              type="button"
              onClick={() => setShowToken(!showToken)}
              className="p-2 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
              title={showToken ? 'Hide token' : 'Show token'}
            >
              {showToken ? <EyeOff className="w-4 h-4 text-slate-500" /> : <Eye className="w-4 h-4 text-slate-500" />}
            </button>
          </div>
        </div>

        {/* Webhook Configuration Block */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <div>
            <h4 className="font-bold text-xs uppercase text-slate-400 tracking-wider">
              Meta Incoming Webhook (Supabase Edge Function) & Optional n8n Bridge
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Copy the Supabase Edge Function URL + Verify Token below into Meta Developer Portal → WhatsApp → Configuration → Webhook for live incoming messages & ✓✓ ticks.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs space-y-1.5">
            <label className="block font-bold text-emerald-800 dark:text-emerald-300 uppercase text-[10px]">
              Meta Incoming Webhook Callback URL (Paste in Meta Portal)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={edgeWebhookCallbackUrl}
                placeholder="Set VITE_WHATSAPP_WEBHOOK_URL in .env"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-mono"
              />
              <button
                type="button"
                onClick={() => handleCopy('edgeWebhook', edgeWebhookCallbackUrl)}
                className="p-2 border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 rounded-lg hover:bg-emerald-100/50"
                title="Copy Supabase Edge Webhook URL"
              >
                {copiedKey === 'edgeWebhook' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-emerald-600" />}
              </button>
            </div>
          </div>

          {/* AI WhatsApp Chatbot Toggle & n8n Bridge */}
          <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 dark:text-white text-xs">
                    AI WhatsApp Chatbot Auto-Reply (Hybrid Bot + Manual Mode)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ON karne par incoming customer messages ka AI reply automatically WhatsApp par jata hai aur Inbox me save hota hai — aur aap kisi bhi chat me manual reply ya Bot Pause kar sakte hain.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setSettings({ ...settings, autoReplyEnabled: !settings.autoReplyEnabled })
                }
                className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-2 transition-colors shrink-0 cursor-pointer ${
                  settings.autoReplyEnabled
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    settings.autoReplyEnabled ? 'bg-white animate-pulse' : 'bg-slate-400'
                  }`}
                />
                <span>{settings.autoReplyEnabled ? 'Chatbot ON' : 'Chatbot OFF'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase">
                  n8n AI Chatbot Webhook URL (Auto-Reply)
                </label>
                {import.meta.env.VITE_N8N_WEBHOOK_URL && (
                  <button
                    type="button"
                    onClick={handleUseProcesslyN8nUrl}
                    className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Use Processly n8n URL
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={settings.webhookUrl || ''}
                  onChange={(e) => setSettings({ ...settings, webhookUrl: e.target.value })}
                  placeholder="https://your-n8n.cloud/webhook/chat_bot_processly"
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleCopy('webhookUrl', settings.webhookUrl)}
                  className="p-2 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'webhookUrl' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-400" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                Verify Token
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={settings.verifyToken || ''}
                  onChange={(e) => setSettings({ ...settings, verifyToken: e.target.value })}
                  placeholder="processly_wa_verify_token"
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleCopy('verifyToken', settings.verifyToken)}
                  className="p-2 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'verifyToken' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-400" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {connFeedback.message && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              connFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}
          >
            {connFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{connFeedback.message}</span>
          </div>
        )}

        {/* Submit & Test Connection */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          {saveSuccess && (
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1 mr-auto">
              <CheckCircle2 className="w-4 h-4" /> Settings saved to Supabase!
            </span>
          )}
          <button
            type="button"
            onClick={handleTestN8n}
            disabled={testingN8n}
            className="px-4 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/50 rounded-xl flex items-center gap-2 disabled:opacity-60 border border-indigo-200 dark:border-indigo-800"
          >
            <Radio className={`w-3.5 h-3.5 ${testingN8n ? 'animate-spin' : ''}`} />
            <span>{testingN8n ? 'Testing Chatbot...' : 'Test Chatbot Webhook'}</span>
          </button>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingConn}
            className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
            <span>{testingConn ? 'Testing Meta API...' : 'Test Meta Connection'}</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md shadow-emerald-500/20 flex items-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </form>

      {/* Interactive Webhook Simulator Box */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-600 animate-pulse" />
              Webhook Tester & Incoming Simulator
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Simulate an incoming WhatsApp customer reply directly into Supabase & your Inbox
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Sender Contact
            </label>
            <select
              value={simContactId}
              onChange={(e) => setSimContactId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
            >
              {chats.length === 0 ? (
                <option value="">Create a chat in Inbox first</option>
              ) : (
                chats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Simulated Inbound Message
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={simText}
                onChange={(e) => setSimText(e.target.value)}
                placeholder="Type customer reply..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleSimulateIncoming}
                disabled={!simContactId}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Simulate Inbound</span>
              </button>
            </div>
          </div>
        </div>

        {simFeedback && (
          <p className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4" /> {simFeedback}
          </p>
        )}
      </div>

      {/* Recent Webhook Logs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-500" />
              Recent Webhook Activity (`whatsapp_webhook_logs`)
            </h3>
            {webhookLogs.length > 0 && (
              <div className="flex items-center gap-1.5 text-[10px] font-bold">
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  Messages: {webhookLogs.filter((l) => l.event_type === 'message').length}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                  Reactions: {webhookLogs.filter((l) => l.event_type === 'reaction').length}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                  Status: {webhookLogs.filter((l) => l.event_type === 'status').length}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
                  Verifications: {webhookLogs.filter((l) => l.event_type === 'verification').length}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={loadLogs}
            className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        </div>

        {webhookLogs.length > 0 &&
          webhookLogs.filter((l) => l.event_type === 'message' || l.event_type === 'reaction').length === 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-bold">
                  Abhi sirf Webhook URL Verification (GET) logs aaye hain — koi incoming MESSAGE (POST) Meta se nahi aaya hai.
                </p>
                <p className="mt-0.5 text-amber-700 dark:text-amber-300">
                  Inbox me live phone messages laane ke liye Meta Developer Portal → WhatsApp → Configuration → Webhook fields → Manage me{' '}
                  <span className="font-mono font-bold">messages</span> Subscribe toggle ON karein (aur App Mode ko Live rakhein), phir doosre phone se{' '}
                  <span className="font-mono font-bold">{settings.phoneNumber || 'your business number'}</span> par ek naya WhatsApp message bhejein.
                </p>
              </div>
            </div>
          )}

        {webhookLogs.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No webhook events recorded yet in Supabase.
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {webhookLogs.map((log) => {
              const badgeClass =
                log.event_type === 'message'
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                  : log.event_type === 'reaction'
                  ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                  : log.event_type === 'status'
                  ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                  : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300';
              const badgeLabel =
                log.event_type === 'verification' ? 'VERIFICATION (URL CHECK)' : log.event_type;

              return (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 text-[11px] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className={`font-mono font-bold uppercase px-1.5 py-0.5 rounded mr-2 ${badgeClass}`}>
                      {badgeLabel}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300 font-mono truncate">
                      {JSON.stringify(log.payload)}
                    </span>
                  </div>
                  <span className="text-slate-400 whitespace-nowrap text-[10px]">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
