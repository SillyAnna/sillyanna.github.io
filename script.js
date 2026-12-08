const discordUserId = '705739559689781259';
const timeZone = 'Asia/Shanghai';
const discordLabels = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', offline: 'Offline' };
const activityVerbs = { 0: 'Playing', 1: 'Streaming', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' };

const quotes = [
  "\"'Cause pretty girls can never die.\"",
  "\"Ningendomo wa, baka da nya.\"",
  "\"Love and online numbers are her coping mechanisms.\"",
  "\"I'm a defect, surgical project.\"",
  "\"I am an angel sent down from above. Praise be the heavens, Praise me I'm the lord.\"",
  "\"Everything means nothing to me.\"",
  "\"I can't do well when I think you're going to leave me but I know I try. Are you going to leave me now?\"",
  "\"Ashes ashes we all fall down..\"",
  "\"Woke up in a field with my head on backwards, now everybody seems like an actor.\"",
  "\"Sorry, forgive me I'm a useless adult.. Though it's useless to regret.\""
];

const $ = id => document.getElementById(id);
let discord = null; // last Lanyard data

// Rotating quote: random start, next one every 8 seconds
let quoteIndex = Math.floor(Math.random() * quotes.length);
$('quote').textContent = quotes[quoteIndex];
setInterval(() => {
  const el = $('quote');
  el.classList.add('fade');
  setTimeout(() => {
    quoteIndex = (quoteIndex + 1) % quotes.length;
    el.textContent = quotes[quoteIndex];
    el.classList.remove('fade');
  }, 400);
}, 8000);

function since(start) {
  const m = Math.max(1, Math.floor((Date.now() - start) / 60000));
  return m < 60 ? `for ${m} min` : `for ${Math.floor(m / 60)} h ${m % 60} min`;
}

function activityIcon(a) {
  const img = a.assets && a.assets.large_image;
  if (!img) return '';
  if (img.startsWith('mp:')) return `https://media.discordapp.net/${img.slice(3)}`;
  if (img.startsWith('spotify:')) return `https://i.scdn.co/image/${img.slice(8)}`;
  return a.application_id ? `https://cdn.discordapp.com/app-assets/${a.application_id}/${img}.png` : '';
}

function renderActivity() {
  if (!discord) return;
  const status = discordLabels[discord.discord_status] ? discord.discord_status : 'offline';
  const dot = $('discord-status');
  dot.className = `dot ${status}`;
  dot.title = `${discordLabels[status]} on Discord`;

  // Prefer a game or app over Spotify; skip custom statuses
  const list = (discord.activities || []).filter(a => a.type !== 4);
  const a = list.find(x => x.type !== 2) || list[0];
  const icon = $('act-icon');
  if (!a) {
    const custom = (discord.activities || []).find(x => x.type === 4);
    const customText = custom ? [custom.emoji && !custom.emoji.id ? custom.emoji.name : '', custom.state].filter(Boolean).join(' ') : '';
    $('act-title').textContent = `${discordLabels[status]} on Discord`;
    $('act-sub').textContent = customText || (status === 'offline' ? '' : 'Not doing anything right now');
    icon.hidden = true;
    return;
  }
  const verb = activityVerbs[a.type] || 'Playing';
  const isSpotify = a.type === 2 && a.name === 'Spotify';
  $('act-title').textContent = isSpotify ? `${verb} ${a.details}` : `${verb} ${a.name}`;
  const parts = isSpotify ? [`by ${a.state}`] : [a.details, a.state].filter(Boolean);
  if (a.timestamps && a.timestamps.start && !isSpotify) parts.push(since(a.timestamps.start));
  $('act-sub').textContent = parts.join(', ');
  const url = activityIcon(a);
  icon.hidden = !url;
  icon.onerror = () => { icon.hidden = true; };
  if (url) { icon.src = url; icon.alt = a.name; }
}

async function getDiscordStatus() {
  try {
    const response = await fetch(`https://api.lanyard.rest/v1/users/${discordUserId}`);
    discord = (await response.json()).data;
    renderActivity();
    // music.js uses this too: Discord knows about a new Spotify song sooner than Spotify's own API
    window.dispatchEvent(new CustomEvent('lanyard', { detail: discord }));
  } catch (error) {
    console.error('Discord Fetch Error:', error);
  }
}

function renderTime() {
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date());
  $('local-time').textContent = `It's ${time.toLowerCase()} for me`;
}

renderTime();
getDiscordStatus();
setInterval(getDiscordStatus, 10000);
setInterval(() => { renderTime(); renderActivity(); }, 15000);
