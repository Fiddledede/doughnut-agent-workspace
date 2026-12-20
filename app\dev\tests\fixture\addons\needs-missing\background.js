doughnut.register('needs-missing', (d) => d.tools.add({ name: 'test_needs_missing', description: 'Test: should never start.', run: () => 'should not run' }));
