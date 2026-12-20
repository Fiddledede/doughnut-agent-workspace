// Test theme for the test kit (dev/tests): a content add-on through the theme doorway.
doughnut.register('sunset-theme', (d) => {
  d.themes.add({ id: 'sunset', name: 'Sunset', mode: 'dark', desc: 'Test add-on: warm orange', vars: {
    '--field': 'hsl(140 14% 15%)', '--bg': 'hsl(20 30% 20%)', '--panel': 'hsl(140 13% 23%)', '--card': 'hsl(140 12% 27%)', '--raised': 'hsl(140 12% 33%)', '--line': 'hsl(140 10% 39%)', '--text': '#eef3ec', '--muted': 'hsl(120 10% 80%)', '--scroll': 'hsl(140 10% 44%)',
    '--accent': 'hsl(25 85% 72%)', '--accent-ink': 'hsl(25 85% 80%)', '--accent-dark': 'hsl(25 45% 14%)', '--secondary': 'hsl(195 50% 72%)',
    '--ok': '#b8f0c8', '--warn': '#f6d58a', '--bad': '#ffb5ad', '--dot': '#f2c94c', '--dotring': 'transparent', '--sel': 'color-mix(in srgb, var(--text) 22%, var(--card))', '--termbg': 'hsl(140 16% 10%)', '--termfg': '#eef3ec', '--termsel': 'rgba(240,170,120,.28)' } });
});
