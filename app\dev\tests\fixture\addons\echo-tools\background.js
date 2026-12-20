// Test only: an add-on agent tool.
doughnut.register('echo-tools', (d) => d.tools.add({ name: 'echo_test', description: 'Test: says how many projects there are.', run: (a) => 'echo-tools sees ' + d.workspace.projects().length + ' projects' + (a.say ? ' and says ' + a.say : '') }));
