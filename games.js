// Favorite games. Steam games: appid is the number in the store link, store.steampowered.com/app/<appid>/
// Games not on Steam: give url, platform and optionally image (a 600x900 cover); without image they show as a name tile.
const games = [
  { name: 'Needy Girl Overdose', appid: 1451940 },
  { name: 'Subnautica', appid: 264710 },
  { name: 'Subnautica 2', appid: 1962700 },
  { name: 'Cyberpunk 2077', appid: 1091500 },
  { name: 'Deadlock', appid: 1422450 },
  { name: 'Hypixel Skyblock', url: 'https://hypixel.net/', platform: 'Minecraft', image: 'assets/games/hypixel-skyblock.jpg' },
  { name: 'Terraria', appid: 105600 },
  { name: 'Fortnite', url: 'https://www.fortnite.com/', platform: 'Epic Games', image: 'assets/games/fortnite.jpg' },
  { name: 'VRChat', appid: 438100 },
  { name: 'Team Fortress 2', appid: 440 },
  { name: 'Deepwoken', url: 'https://www.roblox.com/games/4111023553/Deepwoken', platform: 'Roblox', image: 'assets/games/deepwoken.jpg' },
];

function renderGames() {
  const grid = document.getElementById('game-grid');
  document.getElementById('games-empty').hidden = games.length > 0;
  for (const game of games) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = game.url || `https://store.steampowered.com/app/${game.appid}/`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = game.name;
    // Name tile, like Steam shows for games without a tall cover
    const tile = () => {
      const span = document.createElement('span');
      span.className = 'fallback';
      const name = document.createElement('b');
      name.textContent = game.name;
      span.append(name);
      if (game.platform) {
        const platform = document.createElement('small');
        platform.textContent = game.platform;
        span.append(platform);
      }
      return span;
    };
    if (game.image || game.appid) {
      const img = document.createElement('img');
      img.src = game.image || `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appid}/library_600x900.jpg`;
      img.alt = game.name;
      img.loading = 'lazy';
      img.onerror = () => img.replaceWith(tile());
      a.append(img);
    } else {
      a.append(tile());
    }
    li.append(a);
    grid.append(li);
  }
}

renderGames();
