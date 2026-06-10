// popup.js — iPod Now Chrome Extension

// ─── Theme Definitions ────────────────────────────────────────────────────────
const THEMES = [
  {
    id: 'classic',
    name: 'Classic Pearl',
    body:    '#f0ede8',
    body2:   '#dedad4',
    screen:  '#b8e4c9',
    fg:      '#1a3d2b',
    accent:  '#2d8a55',
    wheel:   '#e2ddd7',
    wheelShadow: '#b5b0aa',
    center:  '#f8f6f3',
    text:    '#2c2420',
    subtext: '#7a6f68',
  },
  {
    id: 'midnight',
    name: 'Midnight',
    body:    '#2a2e3a',
    body2:   '#1e2230',
    screen:  '#1a1f30',
    fg:      '#a8bfe8',
    accent:  '#5b8de8',
    wheel:   '#373d4e',
    wheelShadow: '#1e2230',
    center:  '#3a4055',
    text:    '#d0d8f0',
    subtext: '#6070a0',
  },
  {
    id: 'sakura',
    name: 'Sakura',
    body:    '#f9e8ef',
    body2:   '#f0d0dd',
    screen:  '#fde0ec',
    fg:      '#8b2a50',
    accent:  '#d95580',
    wheel:   '#f0d8e4',
    wheelShadow: '#d4b0c0',
    center:  '#fff0f5',
    text:    '#4a1a2e',
    subtext: '#b06080',
  },
  {
    id: 'aqua',
    name: 'Aqua',
    body:    '#dff2f5',
    body2:   '#c5e8ee',
    screen:  '#c0eaf2',
    fg:      '#0a4a5c',
    accent:  '#1a90b0',
    wheel:   '#cce8f0',
    wheelShadow: '#90c4d0',
    center:  '#eef8fb',
    text:    '#0c2a38',
    subtext: '#4a8090',
  },
  {
    id: 'lavender',
    name: 'Lavender',
    body:    '#ede8f8',
    body2:   '#ddd5f0',
    screen:  '#ddd8f4',
    fg:      '#3a2060',
    accent:  '#7050d0',
    wheel:   '#e0d8f0',
    wheelShadow: '#b8a8d8',
    center:  '#f5f2ff',
    text:    '#1a0a40',
    subtext: '#7060a0',
  },
  {
    id: 'retro',
    name: 'Retro Orange',
    body:    '#f5e8d0',
    body2:   '#e8d0a8',
    screen:  '#1a0e00',
    fg:      '#ff9900',
    accent:  '#ff6600',
    wheel:   '#e0c898',
    wheelShadow: '#b09050',
    center:  '#f8f0dc',
    text:    '#3a2000',
    subtext: '#907040',
  },
];

// ─── State ────────────────────────────────────────────────────────────────────
let currentTheme = THEMES[0];
let pollingInterval = null;
let lastTrackId = null;
let isPlaying = false;
let trackDuration = 0;
let progressTimer = null;
let currentProgress = 0;

// ─── DOM Refs ─────────────────────────────────────────────────────────────────
const loginScreen    = document.getElementById('login-screen');
const ipodScreen     = document.getElementById('ipod-screen');
const settingsPanel  = document.getElementById('settings-panel');

const loginBtn       = document.getElementById('login-btn');
const settingsBtn    = document.getElementById('settings-btn');
const settingsClose  = document.getElementById('settings-close');
const logoutBtn      = document.getElementById('logout-btn');
const applyCustomBtn = document.getElementById('apply-custom');

const albumArt       = document.getElementById('album-art');
const artPlaceholder = document.getElementById('art-placeholder');
const albumWrap      = albumArt.parentElement;
const trackName      = document.getElementById('track-name');
const artistName     = document.getElementById('artist-name');
const progressFill   = document.getElementById('progress-fill');
const progressThumb  = document.getElementById('progress-thumb');
const timeElapsed    = document.getElementById('time-elapsed');
const timeTotal      = document.getElementById('time-total');
const statusLabel    = document.getElementById('status-label');

const btnPlay        = document.getElementById('btn-play');
const btnNext        = document.getElementById('btn-next');
const btnPrev        = document.getElementById('btn-prev');
const btnCenter      = document.getElementById('btn-center');
const btnMenu        = document.getElementById('btn-menu');
const themeGrid      = document.getElementById('theme-grid');

// Color pickers
const pickerBody     = document.getElementById('custom-body-color');
const pickerScreen   = document.getElementById('custom-screen-color');
const pickerAccent   = document.getElementById('custom-accent-color');

// ─── Helpers ──────────────────────────────────────────────────────────────────
function send(msg) {
  return new Promise(resolve => chrome.runtime.sendMessage(msg, resolve));
}

function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function applyTheme(t) {
  const root = document.documentElement.style;
  root.setProperty('--ipod-body',          t.body);
  root.setProperty('--ipod-body2',         t.body2);
  root.setProperty('--ipod-screen-bg',     t.screen);
  root.setProperty('--ipod-screen-fg',     t.fg);
  root.setProperty('--ipod-accent',        t.accent);
  root.setProperty('--ipod-wheel',         t.wheel);
  root.setProperty('--ipod-wheel-shadow',  t.wheelShadow || t.wheel);
  root.setProperty('--ipod-center',        t.center);
  root.setProperty('--ipod-text',          t.text);
  root.setProperty('--ipod-subtext',       t.subtext);

  // also update chrome gradient manually on .ipod
  const ipodEl = document.querySelector('.ipod');
  if (ipodEl) {
    ipodEl.style.backgroundImage = `linear-gradient(160deg, ${lighten(t.body, 10)} 0%, ${t.body} 50%, ${darken(t.body, 6)} 100%)`;
  }

  currentTheme = t;
  chrome.storage.local.set({ savedTheme: t });

  // update active swatch
  document.querySelectorAll('.theme-swatch').forEach(el => {
    el.classList.toggle('active', el.dataset.id === (t.id || 'custom'));
  });
}

function lighten(hex, pct) {
  const n = parseInt(hex.replace('#',''), 16);
  const f = pct / 100;
  const r = Math.min(255, ((n>>16) & 0xff) + 255*f | 0);
  const g = Math.min(255, ((n>>8)  & 0xff) + 255*f | 0);
  const b = Math.min(255, ( n      & 0xff) + 255*f | 0);
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
}

function darken(hex, pct) {
  return lighten(hex, -pct);
}

function updateProgress(progressMs) {
  currentProgress = progressMs;
  if (trackDuration > 0) {
    const pct = Math.min(100, (progressMs / trackDuration) * 100);
    progressFill.style.width = pct + '%';
    progressThumb.style.left = pct + '%';
  }
  timeElapsed.textContent = fmtTime(progressMs);
}

function startProgressTimer() {
  stopProgressTimer();
  progressTimer = setInterval(() => {
    if (isPlaying) {
      currentProgress += 1000;
      if (currentProgress <= trackDuration) updateProgress(currentProgress);
    }
  }, 1000);
}

function stopProgressTimer() {
  if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
}

// ─── Track Display ────────────────────────────────────────────────────────────
function displayTrack(data) {
  if (!data || data.error || !data.item) {
    setIdle();
    return;
  }

  const item   = data.item;
  const trackId = item.id;
  const playing = data.is_playing;

  isPlaying = playing;
  trackDuration = item.duration_ms;
  updateProgress(data.progress_ms || 0);

  // Update playback state visuals
  albumWrap.classList.toggle('playing', playing);
  albumWrap.classList.toggle('paused', !playing);
  statusLabel.textContent = playing ? 'Now Playing' : 'Paused';
  btnPlay.textContent = playing ? '❚❚' : '▶';

  if (playing) startProgressTimer();
  else stopProgressTimer();

  timeTotal.textContent = fmtTime(item.duration_ms);

  // Only re-render track details if track changed
  if (trackId === lastTrackId) return;
  lastTrackId = trackId;

  // Song name
  const name = item.name || 'Unknown';
  trackName.textContent = name;
  // Trigger marquee only if text overflows
  setTimeout(() => {
    const el = trackName;
    const parent = el.parentElement;
    el.classList.toggle('scrolling', el.scrollWidth > parent.clientWidth);
  }, 50);

  // Artist
  const artists = (item.artists || []).map(a => a.name).join(', ');
  artistName.textContent = artists || '—';

  // Album art
  const img = item.album?.images?.[0]?.url;
  if (img) {
    albumArt.src = img;
    albumArt.onload = () => {
      albumArt.classList.add('loaded');
      artPlaceholder.style.display = 'none';
    };
  } else {
    albumArt.classList.remove('loaded');
    artPlaceholder.style.display = '';
  }
}

function setIdle() {
  isPlaying = false;
  stopProgressTimer();
  trackName.textContent = 'Nothing playing';
  trackName.classList.remove('scrolling');
  artistName.textContent = 'Open Spotify to start';
  albumArt.classList.remove('loaded');
  artPlaceholder.style.display = '';
  albumWrap.classList.remove('playing', 'paused');
  statusLabel.textContent = 'Idle';
  btnPlay.textContent = '▶❚❚';
  progressFill.style.width = '0%';
  progressThumb.style.left = '0%';
  timeElapsed.textContent = '0:00';
  timeTotal.textContent = '0:00';
}

// ─── Polling ──────────────────────────────────────────────────────────────────
async function poll() {
  const data = await send({ type: 'NOW_PLAYING' });
  displayTrack(data);
}

function startPolling() {
  poll();
  pollingInterval = setInterval(poll, 5000);
}

function stopPolling() {
  if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }
}

// ─── Init ─────────────────────────────────────────────────────────────────────
async function init() {
  // Restore theme
  const stored = await chrome.storage.local.get('savedTheme');
  if (stored.savedTheme) applyTheme(stored.savedTheme);
  else applyTheme(THEMES[0]);

  buildThemeGrid();

  const { access_token } = await chrome.storage.local.get('access_token');
  if (access_token) {
    showIpod();
  } else {
    showLogin();
  }
}

function showLogin() {
  loginScreen.classList.remove('hidden');
  ipodScreen.classList.add('hidden');
  stopPolling();
}

function showIpod() {
  loginScreen.classList.add('hidden');
  ipodScreen.classList.remove('hidden');
  startPolling();
}

// ─── Theme Grid Builder ───────────────────────────────────────────────────────
function buildThemeGrid() {
  themeGrid.innerHTML = '';
  THEMES.forEach(t => {
    const div = document.createElement('div');
    div.className = 'theme-swatch' + (t.id === currentTheme.id ? ' active' : '');
    div.dataset.id = t.id;

    // Swatch preview = circle split into body / screen / accent
    const svg = `
      <svg width="44" height="44" viewBox="0 0 44 44" xmlns="http://www.w3.org/2000/svg">
        <circle cx="22" cy="22" r="22" fill="${t.body}"/>
        <circle cx="22" cy="18" r="9" fill="${t.screen}"/>
        <circle cx="22" cy="32" r="9" fill="${t.wheel}"/>
        <circle cx="22" cy="32" r="4" fill="${t.center}"/>
        <circle cx="22" cy="18" r="3" fill="${t.accent}"/>
      </svg>`;
    div.innerHTML = `
      <div class="swatch-preview">${svg}</div>
      <span class="swatch-name">${t.name}</span>`;

    div.addEventListener('click', () => applyTheme(t));
    themeGrid.appendChild(div);
  });
}

// ─── Event Listeners ──────────────────────────────────────────────────────────

// Login
loginBtn.addEventListener('click', async () => {
  loginBtn.textContent = 'Connecting…';
  loginBtn.disabled = true;
  const res = await send({ type: 'LOGIN' });
  if (res?.ok) {
    showIpod();
  } else {
    loginBtn.textContent = 'Connect Spotify';
    loginBtn.disabled = false;
    alert('Login failed. Please try again.');
  }
});

// Settings toggle
settingsBtn.addEventListener('click', () => {
  settingsPanel.classList.remove('hidden');
});
settingsClose.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
});

// Logout
logoutBtn.addEventListener('click', async () => {
  await send({ type: 'LOGOUT' });
  lastTrackId = null;
  showLogin();
  settingsPanel.classList.add('hidden');
});

// Apply custom theme
applyCustomBtn.addEventListener('click', () => {
  const body = pickerBody.value;
  const screen = pickerScreen.value;
  const accent = pickerAccent.value;
  applyTheme({
    id: 'custom',
    name: 'Custom',
    body,
    body2:      darken(body, 5),
    screen,
    fg:         darken(screen, 50),
    accent,
    wheel:      lighten(body, -8),
    wheelShadow: darken(body, 12),
    center:     lighten(body, 6),
    text:       darken(body, 55),
    subtext:    darken(body, 35),
  });
});

// Playback controls
btnPlay.addEventListener('click', async () => {
  if (isPlaying) {
    await send({ type: 'PAUSE' });
    isPlaying = false;
    albumWrap.classList.remove('playing');
    albumWrap.classList.add('paused');
    btnPlay.textContent = '▶';
    statusLabel.textContent = 'Paused';
    stopProgressTimer();
  } else {
    await send({ type: 'PLAY' });
    isPlaying = true;
    albumWrap.classList.add('playing');
    albumWrap.classList.remove('paused');
    btnPlay.textContent = '❚❚';
    statusLabel.textContent = 'Now Playing';
    startProgressTimer();
  }
});

btnNext.addEventListener('click', async () => {
  await send({ type: 'NEXT' });
  setTimeout(poll, 800);
});

btnPrev.addEventListener('click', async () => {
  // If >3s into song, restart; else go back
  if (currentProgress > 3000) {
    await send({ type: 'SEEK', position: 0 });
    updateProgress(0);
  } else {
    await send({ type: 'PREV' });
    setTimeout(poll, 800);
  }
});

// Center button = play/pause (same as btnPlay)
btnCenter.addEventListener('click', () => btnPlay.click());

// MENU button = open settings
btnMenu.addEventListener('click', () => {
  settingsPanel.classList.remove('hidden');
});

// Click-to-seek on progress bar
document.getElementById('progress-bar').addEventListener('click', async (e) => {
  const bar  = e.currentTarget;
  const rect = bar.getBoundingClientRect();
  const pct  = (e.clientX - rect.left) / rect.width;
  const pos  = Math.floor(pct * trackDuration);
  updateProgress(pos);
  await send({ type: 'SEEK', position: pos });
});

// ─── Wheel scroll gesture (volume) ───────────────────────────────────────────
let wheelAngle = 0;
let lastX = null, lastY = null;
const wheelEl = document.querySelector('.wheel-outer');

wheelEl.addEventListener('mousedown', (e) => {
  // Don't capture on buttons
  if (e.target.closest('button')) return;
  lastX = e.clientX; lastY = e.clientY;
  wheelEl.setPointerCapture && wheelEl.setPointerCapture(e.pointerId);
});

wheelEl.addEventListener('mousemove', async (e) => {
  if (lastX === null) return;
  const rect   = wheelEl.getBoundingClientRect();
  const cx     = rect.left + rect.width / 2;
  const cy     = rect.top  + rect.height / 2;
  const angle  = Math.atan2(e.clientY - cy, e.clientX - cx);
  const prevAng = Math.atan2(lastY - cy, lastX - cx);
  const delta  = angle - prevAng;

  wheelAngle += delta;
  lastX = e.clientX; lastY = e.clientY;

  // Rotate the wheel slightly for tactile feel
  wheelEl.style.transform = `rotate(${wheelAngle * (180 / Math.PI)}deg)`;

  // Volume adjust every ~0.4 radians of rotation
  if (Math.abs(wheelAngle) > 0.4) {
    const vol = wheelAngle > 0 ? Math.min(100, Math.round(e.movementX)) : 0;
    // We'll just do coarse +5/-5 steps
    wheelAngle = 0;
  }
});

wheelEl.addEventListener('mouseup',   () => { lastX = null; lastY = null; });
wheelEl.addEventListener('mouseleave',() => { lastX = null; lastY = null; });

// ─── Start ────────────────────────────────────────────────────────────────────
init();