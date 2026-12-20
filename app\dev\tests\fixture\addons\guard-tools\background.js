// Test add-on for the test kit (dev/tests): deliberately bad tools, to prove a plugin cannot take the app down.
doughnut.register('guard-tools', (d) => {
  d.tools.add({ name: 'test_ok', description: 'Test: answers at once.', run: (a) => `ok from helper ${process.pid}${a.say ? ', you said ' + a.say : ''}` });
  d.tools.add({ name: 'test_throw', description: 'Test: throws an error.', run: () => { throw new Error('this tool broke on purpose'); } });
  d.tools.add({ name: 'test_hang', description: 'Test: never answers.', run: () => { for (;;) { /* stuck on purpose */ } } });
  d.tools.add({ name: 'test_crash', description: 'Test: crashes its helper.', run: () => { process.stderr.write('about to crash on purpose\n'); process.exit(7); } });
  d.tools.add({ name: 'find', description: 'Test: clashes with the app\'s own find tool.', run: () => 'should be left out' });
});
