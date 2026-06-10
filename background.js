// background.js — handles Spotify OAuth token flow

const SPOTIFY_CLIENT_ID = 'YOUR_SPOTIFY_CLIENT_ID';
const REDIRECT_URI = `https://${chrome.runtime.id}.chromiumapp.org/`;

const SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-recently-played'
].join(' ');

// ─── Token Management ─────────────────────────────────────────────────────────

function generateCodeVerifier(length = 128) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(x => chars[x % chars.length]).join('');
}

async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

async function startAuthFlow() {
  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);

  await chrome.storage.local.set({ code_verifier: verifier });

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPES,
  });

  const authURL = `https://accounts.spotify.com/authorize?${params}`;

  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authURL, interactive: true },
      async (redirectURL) => {
        if (chrome.runtime.lastError || !redirectURL) {
          reject(chrome.runtime.lastError?.message || 'Auth failed');
          return;
        }
        const url = new URL(redirectURL);
        const code = url.searchParams.get('code');
        if (!code) { reject('No code in redirect'); return; }
        try {
          const tokens = await exchangeCode(code, verifier);
          resolve(tokens);
        } catch (e) { reject(e); }
      }
    );
  });
}

async function exchangeCode(code, verifier) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    }),
  });
  if (!res.ok) throw new Error('Token exchange failed');
  const data = await res.json();
  const expiry = Date.now() + data.expires_in * 1000;
  await chrome.storage.local.set({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    token_expiry: expiry,
  });
  return data;
}

async function refreshAccessToken() {
  const { refresh_token } = await chrome.storage.local.get('refresh_token');
  if (!refresh_token) throw new Error('No refresh token');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token,
    }),
  });
  if (!res.ok) throw new Error('Refresh failed');
  const data = await res.json();
  const expiry = Date.now() + data.expires_in * 1000;
  await chrome.storage.local.set({
    access_token: data.access_token,
    token_expiry: expiry,
    ...(data.refresh_token ? { refresh_token: data.refresh_token } : {}),
  });
  return data.access_token;
}

async function getValidToken() {
  const { access_token, token_expiry } = await chrome.storage.local.get(['access_token', 'token_expiry']);
  if (!access_token) return null;
  if (Date.now() > token_expiry - 60000) {
    try { return await refreshAccessToken(); } catch { return null; }
  }
  return access_token;
}

// ─── Spotify API Helpers ──────────────────────────────────────────────────────

async function spotifyFetch(endpoint, method = 'GET', body = null) {
  const token = await getValidToken();
  if (!token) return { error: 'not_authenticated' };
  const opts = {
    method,
    headers: { Authorization: `Bearer ${token}` },
  };
  if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(`https://api.spotify.com/v1${endpoint}`, opts);
  if (res.status === 204 || res.status === 202) return {};
  if (!res.ok) return { error: res.status };
  return res.json();
}

// ─── Message Handler ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case 'LOGIN':
        try { await startAuthFlow(); sendResponse({ ok: true }); }
        catch (e) { sendResponse({ ok: false, error: String(e) }); }
        break;

      case 'LOGOUT':
        await chrome.storage.local.remove(['access_token', 'refresh_token', 'token_expiry']);
        sendResponse({ ok: true });
        break;

      case 'GET_TOKEN':
        sendResponse({ token: await getValidToken() });
        break;

      case 'NOW_PLAYING':
        sendResponse(await spotifyFetch('/me/player/currently-playing'));
        break;

      case 'PLAYBACK_STATE':
        sendResponse(await spotifyFetch('/me/player'));
        break;

      case 'PLAY':
        sendResponse(await spotifyFetch('/me/player/play', 'PUT'));
        break;

      case 'PAUSE':
        sendResponse(await spotifyFetch('/me/player/pause', 'PUT'));
        break;

      case 'NEXT':
        sendResponse(await spotifyFetch('/me/player/next', 'POST'));
        break;

      case 'PREV':
        sendResponse(await spotifyFetch('/me/player/previous', 'POST'));
        break;

      case 'SEEK':
        sendResponse(await spotifyFetch(`/me/player/seek?position_ms=${msg.position}`, 'PUT'));
        break;

      case 'VOLUME':
        sendResponse(await spotifyFetch(`/me/player/volume?volume_percent=${msg.volume}`, 'PUT'));
        break;

      default:
        sendResponse({ error: 'unknown_message' });
    }
  })();
  return true; // keep channel open for async
});