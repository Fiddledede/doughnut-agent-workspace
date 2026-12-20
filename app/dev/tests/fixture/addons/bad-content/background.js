doughnut.register('bad-content', (d) => d.tools.add({ name: 'bad_tool', description: 'Should never load.', run: () => 'loaded?!' }));
