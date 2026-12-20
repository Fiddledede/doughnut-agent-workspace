// An agent's own permission question, answered in the app (feature area part 3, agreed with the maintainer 2026-11-12).
// Claude Code runs a "PermissionRequest" hook the moment it is about to ask (code.claude.com/docs/en/hooks, read
// 2026-11-12). Ours is mcp/doughnut-notify.ps1 with "claude-ask": it posts the question here and waits for the answer.
// What a real Claude Code did when tried (dist/test artifacts/step8-research/hookprobe, 2026-11-12):
//   - its terminal shows its own question at once, while the hook is still waiting: the question is in both places;
//   - the hook answering "allow" settles it ("Allowed by PermissionRequest hook"); answering in the terminal settles it
//     too, and then the hook is NOT stopped: it runs on, and whatever it says later is ignored.
// So the app is never told that the person answered in the terminal. The screen notices instead (keys typed into that
// tab, or the conversation moving on) and lets the question go with "agent-ask-answer" and no decision.
// Nothing here can allow anything by itself: only the person's press on the screen gives a decision; everything else
// (no tab, a question the app cannot put, time running out, the app closing) gives none, and the terminal's own question stands.
const { ipcMain } = require('electron');
const { toWin } = require('./util');

const WAIT_MS = 570000, HOOK_TIMEOUT_S = 600;   // hooks may wait 600 s; the app lets go a little sooner
const asks = new Map(), questions = new Map();   // id -> { id, pty, res, answer, timer }
const one = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const long = (s, n) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n) + '\n…' : t; };

// The question in plain words: what it wants to do, and the thing itself (the command, the file, the address) in full.
// null: a question the app cannot put (Claude Code's own multiple-choice questions and plan approvals need more than yes or no).
function describe(j) {
  const name = String((j && j.tool_name) || ''), i = j && j.tool_input && typeof j.tool_input === 'object' ? j.tool_input : {};
  if (!name || name === 'AskUserQuestion' || name === 'ExitPlanMode') return null;
  if (name === 'Bash' || name === 'PowerShell') return { what: 'wants to run a command', detail: long(i.command, 4000), note: one(i.description, 200) };
  if (name === 'Write') return { what: 'wants to create or replace a file', detail: long(i.file_path, 600), note: '' };
  if (name === 'Edit' || name === 'MultiEdit') return { what: 'wants to change a file', detail: long(i.file_path, 600), note: '' };
  if (name === 'NotebookEdit') return { what: 'wants to change a notebook', detail: long(i.notebook_path, 600), note: '' };
  if (name === 'Read') return { what: 'wants to read a file', detail: long(i.file_path, 600), note: '' };
  if (name === 'WebFetch') return { what: 'wants to open a web address', detail: long(i.url, 600), note: '' };
  if (name === 'WebSearch') return { what: 'wants to search the web', detail: long(i.query, 600), note: '' };
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  let given = ''; try { given = JSON.stringify(i, null, 1); } catch { given = ''; }
  return { what: mcp ? `wants to use the tool "${one(mcp[2].replace(/_/g, ' '), 50)}" (${one(mcp[1].replace(/_/g, ' '), 30)})` : `wants to use ${one(name, 40)}`, detail: given === '{}' ? '' : long(given, 1500), note: '' };
}

function close(id, decision, why) {
  const a = asks.get(String(id)); if (!a) return false;
  asks.delete(a.id); clearTimeout(a.timer);
  try { a.answer(a.res, 200, decision ? { decision } : {}); } catch { /* the hook has gone */ }
  toWin('agent-ask-closed', { id: a.id, pty: a.pty, why });
  if (decision) { const sig = { state: 'working', message: '' }; toWin('agent-state', a.pty, sig); require('./crews').stateOf(a.pty, sig); }   // answered: it carries on
  return true;
}
// From the app's loopback server (main/mcp-server.js): the hook's question. The answer to the hook is { decision: 'allow' |
// 'deny' } or {} for none, sent when the person presses, lets it go, or time runs out.
function fromHook(call, pty, res, answer) {
  let j = null; try { j = JSON.parse(String(call.payload || '')); } catch { j = null; }
  const q = j && j.hook_event_name === 'PermissionRequest' ? describe(j) : null;
  if (pty && j) {   // the tab learns at once that its agent is waiting (Claude Code's own notice comes about six seconds later)
    const sig = { state: 'waiting', message: q ? one(q.what.replace(/^wants to /, 'May it ') + '?', 160) : 'It is asking something' };
    toWin('agent-state', pty, sig); require('./crews').stateOf(pty, sig);
  }
  if (!pty || !q) return answer(res, 200, {});
  for (const old of [...asks.values()]) if (old.pty === pty) close(old.id, '', 'replaced');   // one question at a time per tab: a new one means the old was settled
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), now = Date.now();
  const a = { id, pty, res, answer, timer: setTimeout(() => close(id, '', 'expired'), WAIT_MS) };
  asks.set(id, a);
  res.on('close', () => { if (asks.get(id) === a && !res.writableEnded) close(id, '', 'gone'); });   // the hook was stopped
  toWin('agent-ask', { id, pty, what: q.what, detail: q.detail, note: q.note, at: now, until: now + WAIT_MS });
}

// Claude Code's AskUserQuestion tool can be answered by a PreToolUse hook: return the same questions plus an answers map.
// This keeps the question in Doughnut's conversation and leaves unrelated terminal prompts on the terminal path.
function fromQuestionHook(call, pty, res, answer) {
  let j = null; try { j = JSON.parse(String(call.payload || '')); } catch { j = null; }
  const input = j && j.tool_name === 'AskUserQuestion' && j.tool_input && typeof j.tool_input === 'object' ? j.tool_input : null;
  const raw = input && Array.isArray(input.questions) ? input.questions : [];
  // Keep the card and the answer map in one-to-one sync. If an agent sends a shape we cannot show completely,
  // let Claude Code ask in its own terminal instead of silently dropping a question or option.
  const valid = raw.length > 0 && raw.length <= 4 && raw.every((q) => q && typeof q.question === 'string' && q.question.trim() && q.question.length <= 4000 &&
    (q.header === undefined || typeof q.header === 'string' && q.header.length <= 160) && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 4 &&
    q.options.every((o) => o && typeof o.label === 'string' && o.label.trim() && o.label.length <= 500 && (o.description === undefined || typeof o.description === 'string' && o.description.length <= 1000)) &&
    (q.multiSelect === undefined || typeof q.multiSelect === 'boolean')) && new Set(raw.map((q) => q.question)).size === raw.length;
  if (!pty || !input || !valid) return answer(res, 200, {});
  const qs = raw.map((q) => ({ question: q.question, header: q.header || '', options: q.options.map((o) => ({ label: o.label, description: o.description || '' })), multiSelect: !!q.multiSelect }));
  for (const old of [...questions.values()]) if (old.pty === pty) closeQuestion(old.id, null, 'replaced');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), now = Date.now();
  const a = { id, pty, res, answer, input: { ...input, questions: raw }, questions: qs,
    timer: setTimeout(() => closeQuestion(id, null, 'expired'), WAIT_MS) };
  questions.set(id, a);
  res.on('close', () => { if (questions.get(id) === a && !res.writableEnded) closeQuestion(id, null, 'gone'); });
  const sig = { state: 'waiting', message: 'It is asking a question' }; toWin('agent-state', pty, sig); require('./crews').stateOf(pty, sig);
  toWin('agent-question', { id, pty, questions: qs, at: now, until: now + WAIT_MS });
}
function closeQuestion(id, answers, why) {
  const a = questions.get(String(id)); if (!a) return false;
  let response = {}, shownAnswers = null;
  if (Array.isArray(answers)) {
    if (answers.length !== a.questions.length) return false;
    const out = {}; shownAnswers = [];
    for (const [i, q] of a.questions.entries()) {
      const rawAnswer = answers[i], selected = Array.isArray(rawAnswer) ? rawAnswer : [rawAnswer];
      if ((Array.isArray(rawAnswer) && !q.multiSelect) || selected.some((v) => typeof v !== 'string' || !v.trim() || v.length > 4000) ||
        (Array.isArray(rawAnswer) && new Set(rawAnswer).size !== rawAnswer.length)) return false;
      const value = selected.map((v) => v.trim()).join(', ');
      const originalQuestion = a.input.questions[i].question;
      out[originalQuestion] = value.trim();
      shownAnswers.push(value.trim());
    }
    response = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { ...a.input, answers: out } } };
  }
  questions.delete(a.id); clearTimeout(a.timer);
  try { a.answer(a.res, 200, response); } catch { /* the hook has gone */ }
  if (answers) { const sig = { state: 'working', message: '' }; toWin('agent-state', a.pty, sig); require('./crews').stateOf(a.pty, sig); }
  toWin('agent-question-closed', { id: a.id, pty: a.pty, why, answers: shownAnswers });
  return true;
}
// The screen: the person pressed Allow once ('allow') or Don't allow ('deny'), or the question was settled elsewhere ('').
ipcMain.handle('agent-ask-answer', (e, id, d) => close(id, d === 'allow' ? 'allow' : d === 'deny' ? 'deny' : '', d === 'allow' || d === 'deny' ? 'answered' : 'elsewhere'));
ipcMain.handle('agent-question-answer', (e, id, answers) => closeQuestion(id, answers, 'answered'));
ipcMain.handle('agent-question-terminal', (e, id) => closeQuestion(id, null, 'terminal'));

Object.assign(module.exports, { describe, fromHook, fromQuestionHook, HOOK_TIMEOUT_S, WAIT_MS, closeQuestion });
