// feature area, hand-overs (the maintainer 2026-11-24; design notes): the crew tool takes one task as a hand-over of a
// whole job to another agent, which needs the job written out in full; the panel says "Hand over" and shows the job, free
// agents first; when it is done, the lead is told to check it once and tell the person.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Hand-overs (step 15)';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'ho'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Ho', created: Date.now() }));
  await p.ev(`refreshProjects().then(() => true)`);
  const lead = await p.ev(`startSession('Kit hand-over lead', null, 'shell', 'ho').then(() => agentState.active)`);
  const A = t.agent(path.join(t.ROOT, 'Agent files', 'Sessions', `session-${lead}.txt`)), C = { project: 'Ho', crew: 'UX checklist' };
  const JOB = 'Read the four UX research pages in this project and write a page "UX checklist": the 15 most useful points, one line each, each naming the page it came from.';
  try {
    const tools = await A.tools(), src = fs.readFileSync(path.join(t.APP, 'main', 'mcp-tools.js'), 'utf8'), desc = (/name: 'crew',[\s\S]*?description: '((?:[^'\\]|\\.)*)'/.exec(src) || [])[1] || '';
    t.ok('the crew tool tells agents about hand-overs: one task, a big job, a free agent saves allowance, small jobs stay', tools.includes('crew') && /One task: a hand-over/.test(desc) && /free agent saves your allowance/.test(desc) && /small jobs: do them yourself/.test(desc), desc);
    let r = await A.call('crew', { ...C, tasks: [{ title: 'UX checklist', about: 'Write a checklist.' }] });
    t.ok('a hand-over without the whole job written out is refused, saying why', /needs the whole job in "about"/.test(r.text || r.error || ''), r.text || r.error);
    r = await A.call('crew', { ...C, tasks: [{ title: 'UX checklist', about: JOB }] });
    t.ok('one task with the job in full is proposed as a hand-over, and the agent is told not to do it meanwhile', /Proposed handing over "UX checklist"/.test(r.text) && /Do not do the job yourself/.test(r.text), r.text);
    // the panel: "Hand over", the job as the other agent gets it, no counting
    await p.ev(`crewSetup(${J('ho|UX checklist')}).then(() => 1)`); await t.sleep(400);
    const panel = await p.ev(`({ text: $('#dlg').innerText, btn: [...$('#dlg').querySelectorAll('button.primary')].map((b) => b.textContent).join('|'), facts: ($('#dlg .crewfacts') || {}).childElementCount })`);
    t.ok('its panel says Hand over, explains why, shows the whole job and counts nothing', /Hand over: UX checklist/.test(panel.text) && /to save its own allowance/.test(panel.text) && panel.text.includes(JOB) && panel.btn === 'Hand over' && panel.facts === 0, J(panel));
    // one agent for one job: clicking another agent's row picks it instead (stand-in agents: whichever two can be picked)
    const pickRows = await p.ev(`(() => { const rows = [...$('#dlg').querySelectorAll('.crewrow.crewpick')]; if (rows.length < 2) return 'only ' + rows.length; rows[1].click(); return [...$('#dlg').querySelectorAll('.crewrow')].map((r) => r.querySelector('output').textContent).join(','); })()`);
    t.ok('in a hand-over, clicking an agent\'s row picks that one agent', /^only|^0,1(,0)*$/.test(pickRows) || pickRows.split(',').filter((x) => x === '1').length === 1, pickRows);
    await p.ev(`(() => { const d = $('#dlg'); [...d.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click(); return 1; })()`); await t.sleep(300);
    // done: the lead is told to check it once and tell the person (the run is marked done in the background, as a finish does)
    // what is typed into the lead's tab, caught on its way (the kit's lead is a plain shell, which would treat it as a command)
    await t.main.ev(`(() => { const T = process.mainModule.require('./main/terminals'); globalThis.__kitTyped = []; T.__realType = T.__realType || T.typeInto; T.typeInto = (pty, text) => { globalThis.__kitTyped.push(text); return true; }; return 1; })()`);
    await t.main.ev(`(() => { const C = process.mainModule.require('./main/crews'), r = C.findRun('ho', 'UX checklist'); return C.change('ho', r.id, (b) => { b.state = 'running'; C.tasksOf(b)[0].status = 'done'; return true; }).then(() => 1); })()`);
    const typed = String(await t.main.ev(`(() => { const T = process.mainModule.require('./main/terminals'); T.typeInto = T.__realType; return globalThis.__kitTyped.join(' | '); })()`));
    t.ok('when it is done, the lead is told to check it once and tell the person (not to sum up a crew)', /The job you handed over, "UX checklist", is done/.test(typed) && /fix only what is clearly wrong/.test(typed.replace(/\s+/g, ' ')), typed.slice(-400));
    const view = await p.ev(`(() => { const r = crews.get('ho|UX checklist'); return r ? crewLabel(r) : ''; })()`);
    t.ok('the crew view and tab call it a hand-over', view === 'Hand-over: UX checklist', view);
  } finally { A.end(); }
};
