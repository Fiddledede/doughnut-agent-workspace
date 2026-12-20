// Standard themes (stage 10a, chosen by the maintainer 2026-11-15; six since stage 10f, the other four in plugins/themes-more): each names a few colours (its seed) and the app builds and checks the
// rest (src/08a-colour.js). Midnight lives in the app itself (src/09-themes.js), so there is always a theme even if this
// plugin is switched off or broken. Settings > Appearance shows them in Dark and Light groups, in the order added here.
// Seeds for Obsidian, Ink, Ember, Arctic, Violet, Canopy and Matcha started from kuler.ai palettes (named after each), as
// starting points only; High contrast is for low vision (after GitHub Primer's high-contrast themes).
doughnut.register('themes-standard', (d) => {
  const add = (id, name, desc, seed, plain) => d.themes.add({ id, name, desc, seed, plain });
  add('ink', 'Ink', 'Navy and gold', { bg: '#0d1424', text: '#eef0f5', muted: '#a3adbf', accent: '#e8b84b', second: '#7fa8dc' });
  add('ember', 'Ember', 'Slate with an orange glow', { bg: '#1a2223', text: '#eef1f2', muted: '#a2adaf', accent: '#f07a3e', second: '#8fb8c4' });
  add('high-contrast', 'High contrast', 'Strongest contrast, for low vision', { bg: '#050505', text: '#ffffff', muted: '#d6d6d6', accent: '#ffd60a', second: '#5ec8ff', ok: '#5ee08f', warn: '#ffc53d', bad: '#ff8a80', dot: '#ffd60a' }, true);
  add('stone', 'Stone', 'Warm greige, terracotta', { bg: '#d3cdc0', text: '#2b2822', muted: '#544c3f', accent: 'hsl(14 45% 38%)', second: 'hsl(100 25% 28%)', ok: '#3d6f48', warn: '#85590a', bad: '#9c3a2b', dot: '#e08a00' });
  add('arctic', 'Arctic', 'Cool grey-blue, teal', { bg: '#dde4eb', text: '#18212c', muted: '#46566a', accent: '#2b6fae', second: '#00897d', dot: '#d97706' });
});
