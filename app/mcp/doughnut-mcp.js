// Doughnut Workspace's own MCP server: the small program an agent starts to reach the app.
// It speaks MCP (JSON-RPC 2.0, one message per line on stdin/stdout) to the agent, and passes each tool call on to the
// running app over a private loopback connection (127.0.0.1 only) with the secret key the app writes at startup.
// The app is the referee: every permission check happens there, never here, because an agent could call the app directly.
// It runs on the app's own exe (ELECTRON_RUN_AS_NODE=1), so no separate Node.js install is needed. Plain Node only, no packages.
// Built from the MCP specification (modelcontextprotocol.io), with the official TypeScript SDK as guidance only.
'use strict';
const fs = require('fs');
const http = require('http');

const CONNECT = process.env.DOUGHNUT_CONNECT || '';   // the app's connection file (port, key, tool list), set in the agent's MCP config
const SESSION = process.env.DOUGHNUT_SESSION || '';   // the agent session's file, when the agent was started inside the app
const readConnect = () => { try { return JSON.parse(fs.readFileSync(CONNECT, 'utf8')); } catch { return null; } };
const who = () => ((readConnect() || {}).user || '').trim();   // the name set in the app's Settings > Context, if any
const notOpen = () => `Doughnut Workspace isn't open, so this tool can't reach it. Ask ${who() || 'the person using the app'} to start it, or carry on without it.`;
const log = (msg) => process.stderr.write('[doughnut-mcp] ' + msg + '\n');   // stdout is only for MCP messages
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');

// One tool call, passed to the app. Resolves to the app's answer, or { closed: true } when the app cannot be reached.
// The only codes the app's own server sends (main/mcp-server.js), with what each means.
const HTTP_REASONS = { 200: 'answered', 400: 'the request could not be read', 403: 'not allowed: the connection key or the address was wrong' };
function callApp(tool, args) {
  const c = readConnect();
  if (!c || !c.running || !c.port || !c.key) return Promise.resolve({ closed: true });
  const body = JSON.stringify({ tool, args: args || {}, session: SESSION });
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: c.port, path: '/call', method: 'POST', timeout: 660000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Doughnut-Key': c.key } }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { data += d; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch { resolve({ error: 'The app sent back an answer that could not be read (HTTP code ' + res.statusCode + ' (' + (HTTP_REASONS[res.statusCode] || 'unexpected from the app') + ')).' }); } });
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'The app did not answer within 11 minutes.' }); });
    req.on('error', () => resolve({ closed: true }));   // nothing listening: the app was closed without tidying up
    req.end(body);
  });
}

// Tools per project (feature area): the servers this tab did not get, from its session file (written by the app before the
// agent starts). Agents read server instructions at the start of every session, so they know what to ask for with
// ask_for_tool without having to open the session file first (a regression test 2026-10-28: they never did).
function offServers() {
  let text = ''; try { text = SESSION ? fs.readFileSync(SESSION, 'utf8') : ''; } catch { return ''; }
  const m = /^MCP servers installed but off[^\n]*\n((?:- [^\n]*\n?)+)/m.exec(text);
  return m ? ' MCP servers installed but off for this session; if a job needs what one does (not just something you can do another way), ask for it with ask_for_tool:\n' + m[1].trim() : '';
}
async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  const reply = (result) => isRequest && send({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => isRequest && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize': {
      const c = readConnect() || {};
      return reply({
        protocolVersion: (params && params.protocolVersion) || '2025-06-18',   // the tool messages used here are the same in every version so far
        capabilities: { tools: {} },
        serverInfo: { name: 'doughnut-workspace', version: c.version || '0' },
        instructions: `Tools for reading and changing the projects, boards and pages in Doughnut Workspace, the app ${c.user ? c.user + ' uses' : 'this person uses'} to organise work.` + offServers()
      });
    }
    case 'ping': return reply({});
    case 'tools/list': {
      const c = readConnect();   // the app keeps the list in its connection file, so agents still see the tools while it is closed
      return reply({ tools: (c && Array.isArray(c.tools)) ? c.tools : [] });
    }
    case 'tools/call': {
      const name = params && params.name;
      const r = await callApp(name, params && params.arguments);
      if (r.closed) return reply({ content: [{ type: 'text', text: notOpen() }], isError: true });
      if (r.error) return reply({ content: [{ type: 'text', text: r.error }], isError: true });
      return reply({ content: Array.isArray(r.content) ? r.content : [{ type: 'text', text: String(r.text == null ? '' : r.text) }] });
    }
    default:
      if (isRequest) return fail(-32601, 'Not supported by this server: ' + method);   // notifications (no id) need no answer
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Could not read that message' } }); continue; }
    for (const m of Array.isArray(msg) ? msg : [msg]) handle(m).catch((err) => log('error: ' + (err && err.message || err)));
  }
});
process.stdin.on('end', () => process.exit(0));   // the agent closed the connection
