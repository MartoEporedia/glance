// Glance OAuth Worker
// Gestisce l'intero flusso OAuth lato server: auth → callback → redirect tokens all'estensione.
// L'estensione usa solo browser.identity.launchWebAuthFlow e non fa mai fetch diretti qui.
//
// Deploy:
//   wrangler kv:namespace create AUTH_STATE   → copia l'id in wrangler.toml
//   wrangler secret put CLIENT_SECRET
//   wrangler deploy

const CLIENT_ID = '631577846016-u74p0q7v8f1aefj7tn18fiigbm1n3vla.apps.googleusercontent.com';
const SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar.readonly';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/auth')     return handleAuth(request, env, url);
    if (url.pathname === '/callback') return handleCallback(request, env, url);
    if (url.pathname === '/refresh')  return handleRefresh(request, env, url);

    return new Response('Not found', { status: 404 });
  }
};

// ─── /auth ────────────────────────────────────────────────────────────────────
// Riceve redirect_to (extension URL) e ext_state dall'estensione,
// salva stato PKCE in KV, rimanda a Google OAuth.

async function handleAuth(request, env, url) {
  const extRedirectTo = url.searchParams.get('redirect_to');
  const extState      = url.searchParams.get('ext_state');

  if (!extRedirectTo || !extState) {
    return new Response('Parametri mancanti: redirect_to, ext_state', { status: 400 });
  }

  const serverState = crypto.randomUUID();
  const pkce = await createPkcePair();

  await env.AUTH_STATE.put(
    `auth:${serverState}`,
    JSON.stringify({ extRedirectTo, extState, pkceVerifier: pkce.verifier }),
    { expirationTtl: 600 }
  );

  const workerCallbackUri = `${new URL(request.url).origin}/callback`;

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id',             CLIENT_ID);
  authUrl.searchParams.set('redirect_uri',          workerCallbackUri);
  authUrl.searchParams.set('response_type',         'code');
  authUrl.searchParams.set('scope',                 SCOPES);
  authUrl.searchParams.set('access_type',           'offline');
  authUrl.searchParams.set('prompt',                'consent select_account');
  authUrl.searchParams.set('state',                 serverState);
  authUrl.searchParams.set('code_challenge',        pkce.challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  return Response.redirect(authUrl.toString(), 302);
}

// ─── /callback ────────────────────────────────────────────────────────────────
// Google rimanda qui con code + state.
// Scambia il code per i token (con client_secret), poi redirige all'estensione.

async function handleCallback(request, env, url) {
  const code        = url.searchParams.get('code');
  const serverState = url.searchParams.get('state');
  const error       = url.searchParams.get('error');

  if (error) {
    return new Response(`Errore Google OAuth: ${error}`, { status: 400 });
  }
  if (!code || !serverState) {
    return new Response('code o state mancanti', { status: 400 });
  }

  const stateData = await env.AUTH_STATE.get(`auth:${serverState}`, { type: 'json' });
  if (!stateData) {
    return new Response('State non valido o scaduto', { status: 400 });
  }
  await env.AUTH_STATE.delete(`auth:${serverState}`);

  const { extRedirectTo, extState, pkceVerifier } = stateData;
  const workerCallbackUri = `${new URL(request.url).origin}/callback`;

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id:     CLIENT_ID,
      client_secret: env.CLIENT_SECRET,
      redirect_uri:  workerCallbackUri,
      grant_type:    'authorization_code',
      code,
      code_verifier: pkceVerifier
    })
  });

  const redirectUrl = new URL(extRedirectTo);
  redirectUrl.searchParams.set('state', extState);

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    redirectUrl.searchParams.set('error', 'token_exchange_failed');
    redirectUrl.searchParams.set('error_description', err);
    return Response.redirect(redirectUrl.toString(), 302);
  }

  const tokens = await tokenRes.json();
  redirectUrl.searchParams.set('access_token', tokens.access_token);
  redirectUrl.searchParams.set('expires_in',   String(tokens.expires_in || 3600));
  if (tokens.refresh_token) {
    redirectUrl.searchParams.set('refresh_token', tokens.refresh_token);
  }

  return Response.redirect(redirectUrl.toString(), 302);
}

// ─── /refresh ─────────────────────────────────────────────────────────────────
// Riceve refresh_token dall'estensione via launchWebAuthFlow,
// chiama Google per il rinnovo, redirige all'estensione con il nuovo access_token.

async function handleRefresh(request, env, url) {
  const refreshToken  = url.searchParams.get('refresh_token');
  const extRedirectTo = url.searchParams.get('redirect_to');
  const extState      = url.searchParams.get('ext_state');

  if (!refreshToken || !extRedirectTo || !extState) {
    return new Response('Parametri mancanti: refresh_token, redirect_to, ext_state', { status: 400 });
  }

  const redirectUrl = new URL(extRedirectTo);
  redirectUrl.searchParams.set('state', extState);

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id:     CLIENT_ID,
      client_secret: env.CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type:    'refresh_token'
    })
  });

  if (!tokenRes.ok) {
    redirectUrl.searchParams.set('error', 'refresh_failed');
    return Response.redirect(redirectUrl.toString(), 302);
  }

  const tokens = await tokenRes.json();
  redirectUrl.searchParams.set('access_token', tokens.access_token);
  redirectUrl.searchParams.set('expires_in',   String(tokens.expires_in || 3600));

  return Response.redirect(redirectUrl.toString(), 302);
}

// ─── PKCE helpers ─────────────────────────────────────────────────────────────

async function createPkcePair() {
  const bytes = new Uint8Array(64);
  crypto.getRandomValues(bytes);
  const verifier = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  return { verifier, challenge };
}
