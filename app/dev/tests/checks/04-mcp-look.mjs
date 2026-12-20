// The app's own MCP server, as an agent sees it: the tool list and the Look tools (always allowed, no pop-up).
export const title = 'MCP: tool list and reading';
export const needsApp = true;
export const TOOLS = ['add_card', 'ask_for_tool', 'catalogue_report', 'code_project', 'comments', 'create_board', 'create_project', 'crew', 'delete', 'edit_page', 'file_info', 'find', 'freesound', 'history', 'list_projects', 'manage_mcp_server', 'offer_choices', 'page_picture', 'project_memory', 'read_board', 'read_page', 'rename_board', 'restore_version', 'show_in_app', 'task', 'versions', 'write_page'];
export default async (t) => {
  const a = t.agent();
  try {
    const tools = (await a.tools()).sort();
    t.ok('an agent sees all the app\'s tools (one from the Resources plugin)', tools.join(',') === TOOLS.join(','), tools.join(', '));
    let r = await a.call('list_projects');
    t.ok('list_projects names both projects', !r.error && r.text.includes('Sample Project') && r.text.includes('Second Project'), r.text.slice(0, 200));
    r = await a.call('read_board', { project: 'sample project', board: 'ideas' });
    t.ok('read_board (names in any case): the note, the link and the image path', !r.error && r.text.includes('Glaze should drip') && r.text.includes('https://www.blender.org/') && r.text.includes('assets/sunrise.png'), r.text.slice(0, 400));
    r = await a.call('read_page', { project: 'Sample Project', page: 'Welcome' });
    t.ok('read_page: the text and a version stamp', !r.error && r.text.includes('Look at the sunrise') && /Version: [0-9a-f]{10}/.test(r.text), r.text.slice(0, 300));
    r = await a.call('read_board', { project: 'Sample Project', board: 'Nope' });
    t.ok('a board that is not there: a plain answer naming the real ones', r.text.includes('Ideas') && !/ENOENT|undefined|at Object/.test(r.text), r.text.slice(0, 300));
    r = await a.call('read_page', { project: 'Nope', page: 'x' });
    t.ok('a project that is not there: a plain answer naming the real ones', r.text.includes('Sample Project') && !/ENOENT|undefined/.test(r.text), r.text.slice(0, 300));
    r = await a.call('find', { text: 'sunrise' });
    t.ok('find (Search plugin) finds the word in both projects: card, page lines and the file', !r.error && r.text.includes('Sample Project') && r.text.includes('Second Project') && r.text.includes('sunrise.png'), r.text.slice(0, 500));
    r = await a.call('find', { text: 'lighthouse', project: 'Second Project' });
    t.ok('find in one project only', !r.error && r.text.includes('Lighthouse') && !r.text.includes('Sample Project'), r.text.slice(0, 300));
  } finally { a.end(); }
};
