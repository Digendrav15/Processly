// Supabase Edge Function: Meta WhatsApp Cloud API Incoming Webhook Handler
// Handles:
// 1. GET  -> Meta Webhook Verification (hub.mode, hub.verify_token, hub.challenge)
// 2. POST -> Inbound customer messages (text, image, video, document, audio, reaction)
//            + Delivery/Read status ticks (sent, delivered, read, failed)
//            + Downloads Meta media & uploads to Supabase Storage 'WhatsApp_Media' bucket

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'X-Processly-Webhook-Version': 'v3-chatbot',
};

function getSupabaseAdmin() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey =
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  return createClient(supabaseUrl, serviceKey);
}

async function getConfigFromDB(supabase: any) {
  const envToken = Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '';
  const envAccess = Deno.env.get('WHATSAPP_ACCESS_TOKEN') || '';
  const envVersion = Deno.env.get('WHATSAPP_API_VERSION') || 'v21.0';
  const envBotWebhook = Deno.env.get('WHATSAPP_BOT_N8N_URL') || '';

  const { data } = await supabase
    .from('whatsapp_settings')
    .select('verify_token, access_token, api_version, phone_number_id, auto_reply_enabled, webhook_url, business_name')
    .order('created_at', { ascending: true })
    .limit(1);

  const row = Array.isArray(data) ? data[0] : null;
  const dbWebhook = String(row?.webhook_url || '').trim();
  const safeBotWebhook =
    envBotWebhook || (dbWebhook && !dbWebhook.includes('/functions/v1/') ? dbWebhook : '');

  return {
    verifyToken: envToken || row?.verify_token || '',
    accessToken: envAccess || row?.access_token || '',
    apiVersion: row?.api_version || envVersion,
    phoneNumberId: row?.phone_number_id || '',
    autoReplyEnabled: Boolean(row?.auto_reply_enabled),
    botWebhookUrl: safeBotWebhook,
    businessName: row?.business_name || 'WhatsApp Business',
  };
}

function formatForWhatsApp(text: string) {
  return String(text || '')
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)')
    .trim();
}

function extractTextFieldFallback(str: string): string {
  const m = String(str || '').match(/"(?:text|reply|message|output)"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!m) return '';
  try {
    return JSON.parse(`"${m[1]}"`);
  } catch {
    return m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }
}

function parseN8nBotOutput(rawText: string): string {
  if (!rawText) return '';
  let data: any = rawText;
  try {
    data = JSON.parse(rawText);
  } catch {
    const extracted = extractTextFieldFallback(rawText);
    return formatForWhatsApp(extracted || rawText);
  }

  let candidate: any = data;
  if (Array.isArray(data) && data.length > 0) {
    candidate = data[0]?.output !== undefined ? data[0].output : data[0];
  } else if (data && typeof data === 'object') {
    candidate = data.output !== undefined ? data.output : data;
  }

  if (typeof candidate === 'string') {
    try {
      const inner = JSON.parse(candidate);
      if (inner && typeof inner === 'object') {
        candidate = inner;
      } else {
        return formatForWhatsApp(candidate);
      }
    } catch {
      const extracted = extractTextFieldFallback(candidate);
      return formatForWhatsApp(extracted || candidate);
    }
  }

  if (candidate && typeof candidate === 'object') {
    const txt =
      candidate.reply ||
      candidate.text ||
      candidate.message ||
      candidate.output ||
      candidate.answer ||
      '';
    return formatForWhatsApp(String(txt || ''));
  }

  return formatForWhatsApp(String(candidate || ''));
}

async function generateDirectAIReply(
  supabase: any,
  chatId: string,
  inboundText: string,
  customerName: string,
  businessName: string
): Promise<string> {
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
  const openAiKey = Deno.env.get('OPENAI_API_KEY') || '';
  if (!geminiKey && !openAiKey) return '';

  const { data: recentRows } = await supabase
    .from('whatsapp_messages')
    .select('sender, message_text')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: false })
    .limit(8);

  const history = Array.isArray(recentRows) ? [...recentRows].reverse() : [];
  const customPrompt = Deno.env.get('WHATSAPP_BOT_SYSTEM_PROMPT') || '';
  const systemPrompt =
    customPrompt ||
    `You are the official WhatsApp AI Assistant for ${businessName}. Customer name: ${customerName}. Reply politely, clearly, and concisely in the customer's language (Hindi, Hinglish, or English). Never invent prices, appointments, or medical diagnoses; offer human support handoff if needed.`;

  if (openAiKey) {
    try {
      const messages = [
        { role: 'system', content: systemPrompt },
        ...history
          .filter((m: any) => m.message_text)
          .map((m: any) => ({
            role: m.sender === 'customer' ? 'user' : 'assistant',
            content: String(m.message_text),
          })),
      ];
      if (!messages.some((m) => m.role === 'user' && m.content === inboundText)) {
        messages.push({ role: 'user', content: inboundText });
      }
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: 'gpt-4o-mini', messages, max_tokens: 450 }),
      });
      const json = await res.json();
      const reply = json?.choices?.[0]?.message?.content;
      if (res.ok && reply) return formatForWhatsApp(reply);
    } catch (err) {
      console.warn('OpenAI WhatsApp bot error:', err);
    }
  }

  if (geminiKey) {
    try {
      const conversationText = history
        .filter((m: any) => m.message_text)
        .map((m: any) => `${m.sender === 'customer' ? 'Customer' : 'Assistant'}: ${m.message_text}`)
        .join('\n');
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `${conversationText ? `Recent chat:\n${conversationText}\n\n` : ''}Latest customer message: ${inboundText}`,
                  },
                ],
              },
            ],
          }),
        }
      );
      const json = await res.json();
      const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (res.ok && reply) return formatForWhatsApp(reply);
    } catch (err) {
      console.warn('Gemini WhatsApp bot error:', err);
    }
  }

  return '';
}

async function triggerChatbotAutoReply(
  supabase: any,
  config: any,
  params: {
    chatId: string;
    waId: string;
    displayPhone: string;
    customerName: string;
    inboundText: string;
    phoneNumberId: string;
    botPaused: boolean;
  }
) {
  if (!config.autoReplyEnabled || params.botPaused) return;
  if (!config.accessToken || !params.phoneNumberId || !params.inboundText) return;

  let replyText = '';
  let botSource = 'fallback';
  let botError: string | null = null;

  // 1. Try n8n AI Agent Webhook URL (with automatic /webhook-test/ -> /webhook/ fallback)
  if (config.botWebhookUrl && /^https?:\/\//i.test(config.botWebhookUrl)) {
    const urlsToTry = [config.botWebhookUrl];
    if (config.botWebhookUrl.includes('/webhook-test/')) {
      urlsToTry.push(config.botWebhookUrl.replace('/webhook-test/', '/webhook/'));
    }

    for (const botUrl of urlsToTry) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        const n8nRes = await fetch(botUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            message: params.inboundText,
            chatInput: params.inboundText,
            query: params.inboundText,
            user_input: params.inboundText,
            sessionId: params.chatId,
            conversationId: params.chatId,
            conversation_id: params.chatId,
            source: 'whatsapp_chatbot',
            channel: 'whatsapp',
            customerName: params.customerName,
            businessName: config.businessName,
            customer: {
              name: params.customerName,
              phone: params.displayPhone,
              waId: params.waId,
            },
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        const raw = await n8nRes.text();
        if (n8nRes.ok) {
          replyText = parseN8nBotOutput(raw);
          if (replyText) {
            botSource = 'n8n_ai_agent';
            botError = null;
            break;
          }
        } else if (n8nRes.status === 404) {
          botError =
            'n8n HTTP 404: Workflow Active/Published nahi hai. n8n Editor me top-right toggle ON (Publish) karein.';
        } else {
          botError = `n8n HTTP ${n8nRes.status}: ${raw.slice(0, 180)}`;
        }
      } catch (err: any) {
        botError = err?.message || 'Unable to reach n8n Chatbot Webhook URL';
      }
    }
  }

  // 2. Try Direct AI (OpenAI / Gemini secret) if n8n returned nothing
  if (!replyText) {
    const aiReply = await generateDirectAIReply(
      supabase,
      params.chatId,
      params.inboundText,
      params.customerName,
      config.businessName
    );
    if (aiReply) {
      replyText = aiReply;
      botSource = 'direct_ai';
    }
  }

  // 3. Built-in Smart Welcome Fallback if no external AI is configured yet
  if (!replyText && !config.botWebhookUrl) {
    const welcomeOverride = Deno.env.get('WHATSAPP_BOT_WELCOME_TEXT') || '';
    replyText =
      welcomeOverride ||
      `Namaste ${params.customerName} ji! *${config.businessName}* WhatsApp Assistant me aapka swagat hai.\n\nAapka message mil gaya hai — hamari team / AI assistant aapki sahayata ke liye upalabdh hai. Kripya apni query ya appointment details share karein.`;
  }

  if (!replyText) {
    if (botError) {
      await supabase.from('whatsapp_webhook_logs').insert({
        event_type: 'message',
        phone_number_id: params.phoneNumberId,
        payload: { chatbot_error: botError, chat_id: params.chatId },
        processed: false,
        error_message: botError,
      });
    }
    return;
  }

  // 4. Send reply to customer via Meta WhatsApp Cloud API
  const endpoint = `https://graph.facebook.com/${config.apiVersion}/${params.phoneNumberId}/messages`;
  let botWamid: string | null = null;
  let metaOk = false;
  let metaErr: string | null = null;

  try {
    const metaRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.waId,
        type: 'text',
        text: { preview_url: true, body: replyText },
      }),
    });
    const metaJson = await metaRes.json();
    metaOk = metaRes.ok;
    botWamid = metaJson?.messages?.[0]?.id || null;
    if (!metaOk) {
      metaErr = metaJson?.error?.message || `Meta send failed (${metaRes.status})`;
    }
  } catch (err: any) {
    metaErr = err?.message || 'Network error sending bot reply';
  }

  const nowIso = new Date().toISOString();
  await supabase.from('whatsapp_messages').insert({
    chat_id: params.chatId,
    wa_message_id: botWamid,
    direction: 'outbound',
    sender: 'agent',
    sender_name: 'AI WhatsApp Bot',
    message_text: replyText,
    media_type: 'text',
    template_params: { isBot: true, botSource },
    status: metaOk ? 'sent' : 'failed',
    error_message: metaErr,
  });

  await supabase
    .from('whatsapp_chats')
    .update({
      last_message: replyText,
      last_message_time: nowIso,
      updated_at: nowIso,
    })
    .eq('id', params.chatId);
}

async function fetchAndStoreMetaMedia(
  supabase: any,
  mediaId: string,
  accessToken: string,
  apiVersion: string,
  waId: string,
  fileNameHint?: string
) {
  if (!mediaId || !accessToken) return { mediaUrl: null, fileSize: null };

  try {
    // 1. Get temporary download URL from Meta Graph API
    const metaInfoRes = await fetch(
      `https://graph.facebook.com/${apiVersion}/${mediaId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!metaInfoRes.ok) return { mediaUrl: null, fileSize: null };
    const metaInfo = await metaInfoRes.json();
    if (!metaInfo?.url) return { mediaUrl: null, fileSize: null };

    // 2. Download binary media file
    const mediaRes = await fetch(metaInfo.url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!mediaRes.ok) return { mediaUrl: null, fileSize: null };

    const bytes = new Uint8Array(await mediaRes.arrayBuffer());
    const mimeType = metaInfo.mime_type || mediaRes.headers.get('content-type') || 'application/octet-stream';
    const ext = mimeType.split('/')[1]?.split(';')[0] || 'bin';
    const safeName = (fileNameHint || `${mediaId}.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `whatsapp/inbound_${waId}/${Date.now()}_${safeName}`;

    // 3. Ensure 'WhatsApp_Media' bucket exists (service role) & upload inbound media
    await supabase.storage.createBucket('WhatsApp_Media', { public: true }).catch(() => {});

    for (const bucket of ['WhatsApp_Media', 'Profile_Images']) {
      const { error } = await supabase.storage.from(bucket).upload(storagePath, bytes, {
        contentType: mimeType,
        upsert: true,
      });
      if (!error) {
        const { data: pub } = supabase.storage.from(bucket).getPublicUrl(storagePath);
        const kb = bytes.byteLength / 1024;
        const fileSize = kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(2)} MB`;
        return { mediaUrl: pub?.publicUrl || null, fileSize };
      }
    }
  } catch (err) {
    console.warn('Meta media sync failed:', err);
  }

  return { mediaUrl: null, fileSize: null };
}

function mapInboundMessageContent(msg: any) {
  const type = msg.type || 'text';
  if (type === 'text') {
    return { mediaType: 'text', text: msg.text?.body || '' };
  }
  if (type === 'image') {
    return {
      mediaType: 'image',
      mediaId: msg.image?.id || null,
      text: msg.image?.caption || '',
      fileName: `image_${msg.id?.slice(-6) || Date.now()}.jpg`,
    };
  }
  if (type === 'video') {
    return {
      mediaType: 'video',
      mediaId: msg.video?.id || null,
      text: msg.video?.caption || '',
      fileName: `video_${msg.id?.slice(-6) || Date.now()}.mp4`,
    };
  }
  if (type === 'audio' || type === 'voice') {
    const audioObj = msg.audio || msg.voice || {};
    return {
      mediaType: 'audio',
      mediaId: audioObj.id || null,
      text: '',
      fileName: `voice_${msg.id?.slice(-6) || Date.now()}.ogg`,
    };
  }
  if (type === 'document') {
    return {
      mediaType: 'document',
      mediaId: msg.document?.id || null,
      text: msg.document?.caption || '',
      fileName: msg.document?.filename || `document_${Date.now()}.pdf`,
    };
  }
  if (type === 'sticker') {
    return {
      mediaType: 'image',
      mediaId: msg.sticker?.id || null,
      text: '',
      fileName: `sticker_${Date.now()}.webp`,
    };
  }
  if (type === 'button') {
    return { mediaType: 'text', text: msg.button?.text || msg.button?.payload || '[Button Reply]' };
  }
  if (type === 'interactive') {
    const reply =
      msg.interactive?.button_reply?.title ||
      msg.interactive?.list_reply?.title ||
      '[Interactive Reply]';
    return { mediaType: 'interactive', text: reply };
  }
  if (type === 'location') {
    const loc = msg.location || {};
    return {
      mediaType: 'text',
      text: `📍 Location: ${loc.name || ''} ${loc.address || ''} (https://maps.google.com/?q=${loc.latitude},${loc.longitude})`.trim(),
    };
  }
  return { mediaType: 'text', text: `[Unsupported message type: ${type}]` };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabase = getSupabaseAdmin();

  // --------------------------------------------------------------------------
  // 1. META WEBHOOK VERIFICATION (GET)
  // --------------------------------------------------------------------------
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');

    const config = await getConfigFromDB(supabase);

    try {
      await supabase.from('whatsapp_webhook_logs').insert({
        event_type: 'verification',
        phone_number_id: config.phoneNumberId || null,
        payload: { mode, token_received: Boolean(token), matched: Boolean(token && token === config.verifyToken) },
        processed: mode === 'subscribe' && Boolean(config.verifyToken) && token === config.verifyToken,
      });
    } catch {
      // Never block Meta webhook verification if logging fails
    }

    if (mode === 'subscribe' && config.verifyToken && token === config.verifyToken) {
      return new Response(challenge || '', {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'text/plain' },
      });
    }

    return new Response('Forbidden: Verify token mismatch', {
      status: 403,
      headers: corsHeaders,
    });
  }

  // --------------------------------------------------------------------------
  // 2. META INCOMING EVENTS (POST)
  // --------------------------------------------------------------------------
  if (req.method === 'POST') {
    try {
      const payload = await req.json();
      const config = await getConfigFromDB(supabase);
      const entries = Array.isArray(payload?.entry) ? payload.entry : [];

      for (const entry of entries) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        for (const change of changes) {
          const value = change?.value || {};
          const phoneNumberId = value?.metadata?.phone_number_id || config.phoneNumberId || null;

          // A. Handle Inbound Messages
          const messages = Array.isArray(value?.messages) ? value.messages : [];
          const contacts = Array.isArray(value?.contacts) ? value.contacts : [];

          for (const msg of messages) {
            const waId = String(msg.from || '').replace(/\D/g, '');
            if (!waId) continue;

            // Skip duplicate Meta webhook retries
            if (msg.id) {
              const { data: dup } = await supabase
                .from('whatsapp_messages')
                .select('id')
                .eq('wa_message_id', msg.id)
                .limit(1);
              if (Array.isArray(dup) && dup.length > 0) {
                continue;
              }
            }

            // Reaction handling (add, change, or remove customer emoji reaction + log webhook)
            if (msg.type === 'reaction' && msg.reaction?.message_id) {
              const targetWamid = msg.reaction.message_id;
              const emoji = typeof msg.reaction.emoji === 'string' ? msg.reaction.emoji : '';
              const { data: targetRows } = await supabase
                .from('whatsapp_messages')
                .select('id, chat_id, reactions')
                .eq('wa_message_id', targetWamid)
                .limit(1);

              const targetMsg = Array.isArray(targetRows) ? targetRows[0] : null;
              const nowIso = new Date().toISOString();

              if (targetMsg) {
                const current = Array.isArray(targetMsg.reactions) ? targetMsg.reactions : [];
                // Remove customer's previous reaction; also drop matching duplicate legacy string on unreact/replace
                const withoutCustomer = current.filter((item: any) => {
                  if (item && typeof item === 'object' && item.by === 'customer') return false;
                  return true;
                });
                const hasSameLegacyString =
                  Boolean(emoji) &&
                  withoutCustomer.some((item: any) => typeof item === 'string' && item === emoji);
                const nextReactions = emoji
                  ? hasSameLegacyString
                    ? withoutCustomer
                    : [...withoutCustomer, { emoji, by: 'customer', wa_id: waId }]
                  : withoutCustomer;

                await supabase
                  .from('whatsapp_messages')
                  .update({ reactions: nextReactions, updated_at: nowIso })
                  .eq('id', targetMsg.id);

                if (targetMsg.chat_id) {
                  await supabase
                    .from('whatsapp_chats')
                    .update({ updated_at: nowIso })
                    .eq('id', targetMsg.chat_id);
                }
              }

              await supabase.from('whatsapp_webhook_logs').insert({
                event_type: 'reaction',
                wa_message_id: msg.id || targetWamid,
                phone_number_id: phoneNumberId,
                payload: msg,
                processed: Boolean(targetMsg),
                error_message: targetMsg ? null : `Target message not found for ${targetWamid}`,
              });
              continue;
            }

            const contact = contacts.find((c: any) => c.wa_id === waId) || contacts[0];
            const customerName = contact?.profile?.name || `+${waId}`;
            const displayPhone = `+${waId}`;

            // Upsert chat in whatsapp_chats
            let { data: existingChat } = await supabase
              .from('whatsapp_chats')
              .select('id, unread_count, customer_name, erp_data')
              .eq('wa_id', waId)
              .limit(1);

            let chatId = Array.isArray(existingChat) && existingChat[0]?.id ? existingChat[0].id : null;
            let currentUnread = Array.isArray(existingChat) && existingChat[0]?.unread_count
              ? Number(existingChat[0].unread_count) || 0
              : 0;
            const botPaused = Boolean(
              Array.isArray(existingChat) ? existingChat[0]?.erp_data?.botPaused : false
            );

            if (!chatId) {
              const { data: insertedChat } = await supabase
                .from('whatsapp_chats')
                .insert({
                  wa_id: waId,
                  phone: displayPhone,
                  customer_name: customerName,
                  company: 'WhatsApp Customer',
                  status: 'open',
                  unread_count: 0,
                })
                .select('id')
                .single();
              chatId = insertedChat?.id || null;
            }

            if (!chatId) continue;

            const mapped = mapInboundMessageContent(msg);
            let mediaUrl = null;
            let fileSize = null;
            if (mapped.mediaId) {
              const stored = await fetchAndStoreMetaMedia(
                supabase,
                mapped.mediaId,
                config.accessToken,
                config.apiVersion,
                waId,
                mapped.fileName
              );
              mediaUrl = stored.mediaUrl;
              fileSize = stored.fileSize;
            }

            let replyToMessageId = null;
            const replyToWamid = msg.context?.id || null;
            if (replyToWamid) {
              const { data: refMsg } = await supabase
                .from('whatsapp_messages')
                .select('id')
                .eq('wa_message_id', replyToWamid)
                .limit(1);
              if (Array.isArray(refMsg) && refMsg[0]?.id) {
                replyToMessageId = refMsg[0].id;
              }
            }

            await supabase.from('whatsapp_messages').insert({
              chat_id: chatId,
              wa_message_id: msg.id || null,
              direction: 'inbound',
              sender: 'customer',
              sender_name: customerName,
              message_text: mapped.text || '',
              media_type: mapped.mediaType,
              media_id: mapped.mediaId || null,
              media_url: mediaUrl,
              file_name: mapped.fileName || null,
              file_size: fileSize,
              reply_to_message_id: replyToMessageId,
              reply_to_wamid: replyToWamid,
              status: 'delivered',
              raw_payload: msg,
            });

            const inboundPreview =
              mapped.text ||
              (mapped.fileName ? `📄 ${mapped.fileName}` : `[${mapped.mediaType || 'message'}]`);
            const nowInboundIso = new Date().toISOString();
            await supabase
              .from('whatsapp_chats')
              .update({
                unread_count: currentUnread + 1,
                last_message: inboundPreview,
                last_message_time: nowInboundIso,
                last_customer_message_at: nowInboundIso,
                status: 'open',
                customer_name:
                  existingChat?.[0]?.customer_name &&
                  !existingChat[0].customer_name.startsWith('+')
                    ? existingChat[0].customer_name
                    : customerName,
                updated_at: nowInboundIso,
              })
              .eq('id', chatId);

            await supabase.from('whatsapp_webhook_logs').insert({
              event_type: 'message',
              wa_message_id: msg.id || null,
              phone_number_id: phoneNumberId,
              payload: msg,
              processed: true,
            });

            // Trigger AI WhatsApp Chatbot reply if enabled & not paused for manual takeover
            const inboundForBot =
              mapped.text ||
              (mapped.mediaType && mapped.mediaType !== 'text'
                ? `[Customer sent ${mapped.mediaType}]`
                : '');
            await triggerChatbotAutoReply(supabase, config, {
              chatId,
              waId,
              displayPhone,
              customerName,
              inboundText: inboundForBot,
              phoneNumberId: phoneNumberId || config.phoneNumberId,
              botPaused,
            });
          }

          // B. Handle Delivery / Read Status Ticks (sent -> delivered -> read -> failed)
          const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
          for (const st of statuses) {
            if (!st.id || !st.status) continue;
            const validStatus = ['sent', 'delivered', 'read', 'failed'].includes(st.status)
              ? st.status
              : 'sent';

            const firstErr = Array.isArray(st.errors) ? st.errors[0] : null;
            const errCodeStr = firstErr?.code ? String(firstErr.code) : null;
            const errMsgStr = firstErr?.message || firstErr?.title || null;
            const nowIso = new Date().toISOString();

            // Check if this wamid belongs to a Group Broadcast member inside template_params.groupDelivery
            let handledAsGroup = false;
            const { data: recentGroupMsgs } = await supabase
              .from('whatsapp_messages')
              .select('id, chat_id, template_params, status')
              .not('template_params', 'is', null)
              .order('created_at', { ascending: false })
              .limit(25);

            if (Array.isArray(recentGroupMsgs)) {
              for (const gMsg of recentGroupMsgs) {
                const gd = gMsg?.template_params?.groupDelivery;
                const gMembers = Array.isArray(gd?.members) ? gd.members : null;
                if (!gMembers) continue;

                const memberIdx = gMembers.findIndex((m: any) => m.waMessageId === st.id);
                if (memberIdx === -1) continue;

                handledAsGroup = true;
                const nextMembers = gMembers.map((m: any, idx: number) => {
                  if (idx !== memberIdx) return m;
                  // Never downgrade 'read' back to 'delivered'/'sent' if Meta events arrive out of order
                  const rank: Record<string, number> = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
                  const keepRead = m.status === 'read' && (validStatus === 'delivered' || validStatus === 'sent');
                  const nextMemberStatus = keepRead
                    ? 'read'
                    : (rank[validStatus] || 0) >= (rank[m.status] || 0) || validStatus === 'failed'
                    ? validStatus
                    : m.status;
                  return {
                    ...m,
                    status: nextMemberStatus,
                    errorCode: validStatus === 'failed' ? errCodeStr : null,
                    errorMessage: validStatus === 'failed' ? errMsgStr : null,
                  };
                });

                const sentCount = nextMembers.filter((m: any) => m.status !== 'failed').length;
                const deliveredCount = nextMembers.filter(
                  (m: any) => m.status === 'delivered' || m.status === 'read'
                ).length;
                const readCount = nextMembers.filter((m: any) => m.status === 'read').length;
                const failedCount = nextMembers.filter((m: any) => m.status === 'failed').length;

                const overallStatus =
                  failedCount === nextMembers.length
                    ? 'failed'
                    : readCount === nextMembers.length
                    ? 'read'
                    : deliveredCount > 0
                    ? 'delivered'
                    : 'sent';

                const firstFailed = nextMembers.find((m: any) => m.status === 'failed');
                const nextTemplateParams = {
                  ...gMsg.template_params,
                  groupDelivery: {
                    ...gd,
                    sentCount,
                    deliveredCount,
                    readCount,
                    failedCount,
                    totalCount: nextMembers.length,
                    members: nextMembers,
                  },
                };

                await supabase
                  .from('whatsapp_messages')
                  .update({
                    status: overallStatus,
                    template_params: nextTemplateParams,
                    error_code: overallStatus === 'failed' ? firstFailed?.errorCode || errCodeStr : null,
                    error_message:
                      overallStatus === 'failed' ? firstFailed?.errorMessage || errMsgStr : null,
                    updated_at: nowIso,
                  })
                  .eq('id', gMsg.id);

                if (gMsg.chat_id) {
                  await supabase
                    .from('whatsapp_chats')
                    .update({ updated_at: nowIso })
                    .eq('id', gMsg.chat_id);
                }
                break;
              }
            }

            if (!handledAsGroup) {
              await supabase
                .from('whatsapp_messages')
                .update({
                  status: validStatus,
                  error_code: errCodeStr,
                  error_message: errMsgStr,
                  updated_at: nowIso,
                })
                .eq('wa_message_id', st.id);
            }

            await supabase.from('whatsapp_webhook_logs').insert({
              event_type: 'status',
              wa_message_id: st.id,
              phone_number_id: phoneNumberId,
              payload: st,
              processed: true,
            });
          }
        }
      }

      return new Response(JSON.stringify({ status: 'EVENT_RECEIVED' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err: any) {
      console.error('Webhook POST error:', err);
      return new Response(JSON.stringify({ error: err?.message || 'Webhook error' }), {
        status: 200, // Return 200 so Meta does not retry malformed payload infinitely
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }

  return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
});
