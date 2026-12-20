doughnut.register('needs-guard', (d) => d.tools.add({ name: 'test_needs', description: 'Test: started after Guard tools.', run: () => 'needs-guard answered' }));
