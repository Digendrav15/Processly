import { createClient } from '@supabase/supabase-js';

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const supabaseUrl = rawSupabaseUrl || 'https://placeholder.supabase.co';
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'placeholder-key'
).trim();

export const isSupabaseConfigured = Boolean(
  rawSupabaseUrl &&
    (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) &&
    rawSupabaseUrl !== 'https://placeholder.supabase.co'
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Resilient fetch wrapper for Supabase:
 * - In Vite local dev (`npm run dev`), tries same-origin `/supabase-api` Node proxy first
 *   (eliminates Chrome QUIC/CORS/ISP DNS `TypeError: Failed to fetch` issues).
 * - Falls back automatically to direct `fetch()` with retry if proxy isn't active or in production.
 */
async function resilientSupabaseFetch(input, init) {
  const reqUrl = typeof input === 'string' ? input : input?.url || '';
  const nativeFetch = globalThis.fetch.bind(globalThis);

  const canUseDevProxy =
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    isSupabaseConfigured &&
    reqUrl.startsWith(supabaseUrl);

  if (canUseDevProxy) {
    const relativePath = reqUrl.slice(supabaseUrl.length);
    const proxyUrl = `${window.location.origin}/supabase-api${relativePath}`;
    try {
      const proxyInput =
        typeof input === 'string' ? proxyUrl : new Request(proxyUrl, input.clone());
      const proxyRes = await nativeFetch(proxyInput, init);
      const contentType = (proxyRes.headers.get('content-type') || '').toLowerCase();
      // Only return proxy response if Vite proxy actually handled it (not SPA index.html fallback)
      if (!contentType.includes('text/html')) {
        return proxyRes;
      }
    } catch {
      // Fall through cleanly to direct fetch below
    }
  }

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const targetInput = input instanceof Request ? input.clone() : input;
      return await nativeFetch(targetInput, init);
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await sleep(300);
    }
  }

  throw new TypeError(
    `Failed to connect to Supabase (${supabaseUrl}). Check internet/ISP/VPN or restart npm run dev. (${lastErr?.message || lastErr})`
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    fetch: resilientSupabaseFetch,
  },
});
