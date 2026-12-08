// Data for the music section: now playing, recently played, top tracks, top artists and the favorites playlist.
// Needs the Vercel env vars SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REFRESH_TOKEN.
// Top tracks/artists need the user-top-read scope on the refresh token.
const ALLOWED = ['https://sillyanna.github.io', 'http://localhost:3000'];
const RANGES = ['short_term', 'medium_term', 'long_term'];
const PLAYLIST = '3iDfZk0AxJiwr9xx04AN7v'; // My all time favourites

// Spotify access tokens last an hour: reuse one while it's valid instead of asking for a new one every request
let cachedToken = null;
let tokenExpires = 0;

async function getAccessToken() {
    if (cachedToken && Date.now() < tokenExpires) return cachedToken;
    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    const refreshToken = process.env.SPOTIFY_REFRESH_TOKEN;
    if (!clientId || !clientSecret || !refreshToken) { console.error('Spotify keys missing from the environment'); return null; }
    const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Basic ' + Buffer.from(clientId.trim() + ':' + clientSecret.trim()).toString('base64')
        },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken })
    });
    if (!response.ok) {
        // Spotify's reason (e.g. invalid_grant, 429 rate limit); contains no keys
        console.error('Spotify token refresh failed:', response.status, await response.text());
        return null;
    }
    const body = await response.json();
    cachedToken = body.access_token;
    tokenExpires = Date.now() + (body.expires_in - 60) * 1000;
    return cachedToken;
}

const slimTrack = t => t && t.album ? {
    id: t.id,
    name: t.name,
    artists: t.artists.map(a => a.name).join(', '),
    album: t.album.name,
    image: (t.album.images[1] || t.album.images[0] || {}).url || '',
    url: t.external_urls.spotify,
    uri: t.uri,
    duration_ms: t.duration_ms
} : null;

export default async function handler(req, res) {
    const origin = req.headers.origin;
    if (!ALLOWED.includes(origin)) return res.status(403).json({ error: 'Access denied' });
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') return res.status(200).end();

    const token = await getAccessToken().catch(e => { console.error('Spotify token request error:', (e.cause && e.cause.code) || e.message); return null; });
    if (!token) return res.status(500).json({ error: 'Failed to authenticate with Spotify' });

    const range = RANGES.includes(req.query.range) ? req.query.range : 'short_term';
    // ?live=1: only what changes while listening (polled every few seconds by the page)
    // ?top=1: only top tracks + artists for one range (the range buttons)
    const mode = req.query.live === '1' ? 'live' : req.query.top === '1' ? 'top' : 'all';
    const get = async path => {
        const r = await fetch('https://api.spotify.com/v1' + path, { headers: { Authorization: `Bearer ${token}` } });
        if (r.status === 204) return null;
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
    };

    // Playlist songs come 100 per page; follow the pages (capped at 5)
    const getPlaylist = async () => {
        const fields = 'next,items(track(id,name,uri,duration_ms,artists(name),album(name,images),external_urls))';
        let page = await get(`/playlists/${PLAYLIST}/tracks?limit=100&fields=${encodeURIComponent(fields)}`);
        const items = [...page.items];
        for (let i = 0; page.next && i < 4; i++) {
            page = await get(page.next.replace('https://api.spotify.com/v1', ''));
            items.push(...page.items);
        }
        return items;
    };

    // Each part: [request, shape of the answer]. Each can fail on its own (e.g. a missing scope) without breaking the rest.
    const parts = {};
    if (mode !== 'top') {
        parts.now = [get('/me/player/currently-playing'),
            v => v && slimTrack(v.item) ? { track: slimTrack(v.item), is_playing: v.is_playing, progress_ms: v.progress_ms } : null];
        parts.recent = [get('/me/player/recently-played?limit=20'),
            v => v.items.map(i => ({ ...slimTrack(i.track), played_at: i.played_at }))];
    }
    if (mode !== 'live') {
        parts.topTracks = [get(`/me/top/tracks?time_range=${range}&limit=10`), v => v.items.map(slimTrack)];
        parts.topArtists = [get(`/me/top/artists?time_range=${range}&limit=8`), v => v.items.map(a => ({
            name: a.name,
            image: (a.images[1] || a.images[0] || {}).url || '',
            url: a.external_urls.spotify
        }))];
    }
    if (mode === 'all') parts.playlist = [getPlaylist(), v => v.map(i => slimTrack(i.track)).filter(Boolean)];

    const keys = Object.keys(parts);
    const settled = await Promise.allSettled(keys.map(k => parts[k][0]));
    const body = Object.fromEntries(keys.map((k, i) => [k,
        settled[i].status === 'fulfilled' ? parts[k][1](settled[i].value) : { error: settled[i].reason.message }]));

    res.setHeader('Cache-Control', mode === 'live' ? 's-maxage=5, stale-while-revalidate=5' : 's-maxage=20, stale-while-revalidate=60');
    return res.status(200).json(body);
}
