// Wrapped in a block: script.js on the same page also declares $
{
const API = 'https://sillyanna-github-io.vercel.app/api/music';
const PLAYLIST_URI = 'spotify:playlist:3iDfZk0AxJiwr9xx04AN7v';
const RANGE_LABEL = { short_term: 'Last 4 weeks', medium_term: 'Last 6 months', long_term: 'All time' };
const BARS = 72;

let range = 'short_term';
let current = null; // { track, playing, progress, at }

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const failText = err => err === '401' || err === '403'
  ? "Spotify didn't allow this, the app may need more permissions"
  : "Couldn't load this right now";

function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Yesterday' : `${d} days ago`;
}

// SoundCloud-style waveform. The shape is decorative (seeded from the track id); the fill is the real progress.
const wave = $('wave');
wave.innerHTML = '<span></span>'.repeat(BARS);
const bars = [...wave.children];

function shapeWave(seed) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  bars.forEach((bar, i) => {
    h = (h * 1103515245 + 12345) | 0;
    const r = ((h >>> 16) & 255) / 255;
    const env = Math.sin(Math.PI * (i + 1) / (BARS + 1));
    bar.style.height = `${20 + 80 * (0.35 * env + 0.65 * r * (0.5 + 0.5 * env))}%`;
  });
}

function tick() {
  if (!current) return;
  const { track, playing, progress, at } = current;
  const pos = playing ? Math.min(progress + Date.now() - at, track.duration_ms) : progress;
  bars.forEach((bar, i) => bar.classList.toggle('on', i < (pos / track.duration_ms) * BARS));
  $('np-time').textContent = pos ? `${mmss(pos)} / ${mmss(track.duration_ms)}` : mmss(track.duration_ms);
  if (playing && pos >= track.duration_ms) { current = null; loadLive(); }
}

function renderNow(now, recent) {
  let track = null, playing = false, progress = 0;
  if (now && !now.error) ({ track, is_playing: playing, progress_ms: progress } = now);
  else if (Array.isArray(recent) && recent.length) track = recent[0];
  if (!track) {
    $('np-status').textContent = 'Spotify';
    $('np-link').textContent = 'Nothing played yet';
    return;
  }
  current = { track, playing, progress: progress || 0, at: Date.now() };
  $('np-status').textContent = playing ? 'Listening now' : 'Last played';
  $('np-status').classList.toggle('live', playing);
  $('np-link').textContent = track.name;
  $('np-link').href = $('np-open').href = track.url;
  $('np-artist').textContent = track.artists;
  $('np-art').src = track.image;
  $('np-art').alt = `${track.album} cover`;
  $('np').style.setProperty('--art', `url("${encodeURI(track.image)}")`);
  shapeWave(track.id || track.name);
  tick();
}

// Lists only redraw when their content changed, so live updates don't flicker. Returns true if it redrew.
const shown = new WeakMap();
function renderList(el, list, row, empty) {
  const html = Array.isArray(list) ? list.map(row).join('') || `<li class="msg">${empty}</li>` : `<li class="msg">${failText(list && list.error)}</li>`;
  if (shown.get(el) === html) return false;
  shown.set(el, html);
  el.innerHTML = html;
  return true;
}

const trackRow = (t, i) => `<li><a href="${esc(t.url)}" target="_blank" rel="noopener">
  <span class="n">${i + 1}</span><img src="${esc(t.image)}" alt="" loading="lazy">
  <span class="t"><b>${esc(t.name)}</b><small>${esc(t.artists)}</small></span>
  <span class="al">${esc(t.album)}</span><span class="d">${mmss(t.duration_ms)}</span></a></li>`;

const artistRow = a => `<li><a href="${esc(a.url)}" target="_blank" rel="noopener">
  <img src="${esc(a.image)}" alt="" loading="lazy"><span>${esc(a.name)}</span></a></li>`;

const recentRow = t => `<li><a href="${esc(t.url)}" target="_blank" rel="noopener">
  <img src="${esc(t.image)}" alt="" loading="lazy">
  <span class="t"><b>${esc(t.name)}</b><small>${esc(t.artists)}</small></span>
  <span class="ago">${ago(t.played_at)}</span></a></li>`;

// Spotify lists a song again for every play: keep only the first of back-to-back repeats
const dedupe = list => Array.isArray(list) ? list.filter((t, i) => !i || t.id !== list[i - 1].id).slice(0, 10) : list;

// Songs Discord showed while this page was open. Spotify's own recently played can lag minutes behind, so these fill the gap.
const heard = [];
let spotifyRecent = [];
function renderRecent() {
  const list = Array.isArray(spotifyRecent)
    ? [...heard, ...spotifyRecent].sort((a, b) => new Date(b.played_at) - new Date(a.played_at))
    : heard.length ? heard : spotifyRecent;
  renderList($('recent'), dedupe(list), recentRow, 'Nothing played yet');
}

// Top tracks + artists per range, so the range buttons switch instantly once a range has loaded
const topCache = {};
function showTop(r, tracks, artists) {
  if (Array.isArray(tracks) || Array.isArray(artists)) topCache[r] = { tracks, artists };
  if (r !== range) return; // the visitor picked another range meanwhile
  renderList($('top-tracks'), tracks, trackRow, 'No top tracks yet');
  renderList($('top-artists'), artists, artistRow, 'No top artists yet');
}

async function loadTop(r) {
  try {
    const response = await fetch(`${API}?top=1&range=${r}`);
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    showTop(r, data.topTracks, data.topArtists);
  } catch (error) {
    console.error('Music Top Error:', error);
  }
}

async function load() {
  try {
    const response = await fetch(`${API}?range=${range}`);
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    if (!discordTrack) renderNow(data.now, data.recent);
    showTop(range, data.topTracks, data.topArtists);
    spotifyRecent = data.recent;
    renderRecent();
    setFavs(data.playlist);
    for (const r of Object.keys(RANGE_LABEL)) if (!topCache[r]) loadTop(r); // get the other ranges ready
  } catch (error) {
    console.error('Music Fetch Error:', error);
    if (favs) return; // a later refresh failed: keep what's shown
    if (!current) { $('np-status').textContent = 'Spotify'; $('np-link').textContent = "Couldn't load Spotify"; }
    for (const id of ['top-tracks', 'top-artists', 'recent']) renderList($(id), { error: 'fetch' });
    if (!favs) setFavs({ error: 'fetch' });
  }
}

// Favorite songs player. Audio can't be hosted here, so a compact Spotify embed plays the songs
// (full songs for visitors logged in to Spotify, 30-second previews for everyone else) and this list drives it.
let favs = null;        // playlist tracks, or [] when they couldn't load
let embed = null;       // Spotify embed controller
let IFrameAPI = null;
let cur = -1;           // index of the loaded song
let shuffle = false;
let lastPos = 0;        // last reported position, to spot a song ending

const favRow = (t, i) => `<li><button type="button" data-i="${i}">
  <span class="n">${i + 1}</span><img src="${esc(t.image)}" alt="" loading="lazy">
  <span class="t"><b>${esc(t.name)}</b><small>${esc(t.artists)}</small></span>
  <span class="al">${esc(t.album)}</span><span class="d">${mmss(t.duration_ms)}</span></button></li>`;

function setFavs(list) {
  if (favs && !Array.isArray(list)) return; // a refresh failed: keep the songs already shown
  const playingUri = favs && favs[cur] && favs[cur].uri;
  favs = Array.isArray(list) ? list : [];
  $('fav-count').textContent = favs.length ? `${favs.length} songs` : '';
  if (!favs.length) $('pl-list').innerHTML = `<li class="msg">${failText(list && list.error)}. The player below still plays the whole playlist.</li>`;
  else if (renderList($('pl-list'), favs, favRow, '') && playingUri) {
    // The playlist changed: find the loaded song again so it stays highlighted
    cur = favs.findIndex(t => t.uri === playingUri);
    markCurrent();
  }
  initPlayer();
}

function initPlayer() {
  if (!IFrameAPI || !favs || embed) return;
  const uri = favs.length ? favs[0].uri : PLAYLIST_URI;
  IFrameAPI.createController($('pl-embed'), { uri, width: '100%', height: 80 }, c => {
    embed = c;
    c.addListener('playback_update', ({ data }) => {
      if (data.isPaused && lastPos > 0 && data.duration && lastPos >= data.duration - 2000) { lastPos = 0; step(1); return; }
      lastPos = data.position;
      setPaused(data.isPaused);
    });
  });
  if (favs.length) show(0);
}

function setPaused(p) {
  $('pl-play').classList.toggle('playing', !p);
  $('pl-play').setAttribute('aria-label', p ? 'Play' : 'Pause');
  document.querySelector('.player').classList.toggle('is-playing', !p);
}

// Put a song on the deck and mark its row
function show(i) {
  cur = i;
  const t = favs[i];
  $('pl-art').src = t.image || 'assets/spotify.png';
  $('pl-art').alt = `${t.album} cover`;
  $('pl-title').textContent = t.name;
  $('pl-artist').textContent = t.artists;
  markCurrent();
}

function markCurrent() {
  for (const b of $('pl-list').querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.i == cur);
}

function playAt(i) {
  if (!embed || !favs.length) return;
  show(i);
  lastPos = 0;
  embed.loadUri(favs[i].uri);
  embed.play();
}

function step(dir) {
  if (!favs.length) return;
  const n = favs.length;
  playAt(shuffle && n > 1 ? (cur + 1 + Math.floor(Math.random() * (n - 1))) % n : (cur + dir + n) % n);
}

$('pl-list').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (+b.dataset.i === cur && embed) embed.togglePlay();
  else playAt(+b.dataset.i);
});
$('pl-play').addEventListener('click', () => embed && embed.togglePlay());
$('pl-prev').addEventListener('click', () => step(-1));
$('pl-next').addEventListener('click', () => step(1));
$('pl-shuffle').addEventListener('click', () => {
  shuffle = !shuffle;
  $('pl-shuffle').setAttribute('aria-pressed', shuffle);
});

// The callback must exist before the API script runs, so the script is added from here
window.onSpotifyIframeApiReady = api => { IFrameAPI = api; initPlayer(); };
const apiScript = document.createElement('script');
apiScript.src = 'https://open.spotify.com/embed/iframe-api/v1';
apiScript.async = true;
document.head.append(apiScript);

// Live part: Listening now and Recently played. On failure, keep what's shown.
async function loadLive() {
  try {
    const response = await fetch(`${API}?live=1`);
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    if (!discordTrack) renderNow(data.now, data.recent);
    spotifyRecent = data.recent;
    renderRecent();
  } catch (error) {
    console.error('Music Live Error:', error);
  }
}

// Discord (via Lanyard, polled in script.js) shows the Spotify song almost instantly, while Spotify's API lags.
// While Discord shows a song it drives the Listening now card; otherwise the Spotify API does.
let discordTrack = null;
window.addEventListener('lanyard', ({ detail }) => {
  const s = detail && detail.listening_to_spotify && detail.spotify;
  const changed = (s ? s.track_id : null) !== (discordTrack ? discordTrack.id : null);
  // The song before counts as played (like on Spotify) once it ran 30 seconds: show it in Recently played now
  if (changed && discordTrack && Date.now() - discordTrack.start > 30000) {
    heard.unshift({ ...discordTrack, played_at: new Date().toISOString() });
    renderRecent();
  }
  discordTrack = s ? {
    id: s.track_id, name: s.song, artists: s.artist.replace(/; /g, ', '), album: s.album, image: s.album_art_url,
    url: `https://open.spotify.com/track/${s.track_id}`, duration_ms: s.timestamps.end - s.timestamps.start, start: s.timestamps.start
  } : null;
  if (discordTrack) renderNow({ track: discordTrack, is_playing: true, progress_ms: Date.now() - discordTrack.start });
  if (changed) loadLive(); // new song: refresh Recently played now (and the card, if Discord has no song)
});

for (const button of document.querySelectorAll('.seg button')) {
  button.addEventListener('click', () => {
    range = button.dataset.range;
    for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', b === button);
    $('artists-range').textContent = RANGE_LABEL[range];
    const cached = topCache[range];
    if (cached) showTop(range, cached.tracks, cached.artists);
    loadTop(range);
  });
}

load();
setInterval(tick, 1000);
// Listening now + Recently played every 10 s; the rest (top tracks, artists, favorites) every minute
setInterval(() => { if (!document.hidden) loadLive(); }, 10000);
setInterval(() => { if (!document.hidden) load(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLive(); });
}
