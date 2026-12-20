// More themes (stage 10f, the maintainer 2026-11-16): four themes moved out of the main list, which keeps six; off until switched on in
// Settings > Add-ons. Seeds as they were in plugins/themes-standard (started from kuler.ai palettes named after each).
doughnut.register('themes-more', (d) => {
  const add = (id, name, desc, seed, plain) => d.themes.add({ id, name, desc, seed, plain });
  add('obsidian', 'Obsidian', 'Gold on near-black', { bg: '#0d0d0d', text: '#f5f3ee', muted: '#a8a49b', accent: '#b8860b', second: '#d8c9a3' });
  add('violet', 'Violet', 'Deep violet, orchid pink', { bg: '#150e22', text: '#f1ecf8', muted: '#b3a7c6', accent: '#c48af7', second: '#f0abfc', bad: '#ef8f9a' });
  add('canopy', 'Canopy', 'Deep green, amber', { bg: '#0b2420', text: '#ecf5f2', muted: '#a3c2ba', accent: '#ffb300', second: '#4fc3b0', ok: '#8fdcae', warn: '#f2c35b', bad: '#ef9a8f', dot: '#ffb300' });
  add('matcha', 'Matcha', 'Soft sage, olive and gold', { bg: '#d9e0cf', text: '#1c2418', muted: '#46523f', accent: '#3f5f37', second: '#8a6d12', dot: '#c88a00' });
});
