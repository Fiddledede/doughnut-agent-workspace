// Stage 10g, the finish (the maintainer 2026-11-17): the rules file speaks for whoever uses the app (audit A5, 2026-10-20: it described
// the maintainer to everyone). How much agents explain and how they treat money come from Settings > About you; unset, as before.
export const title = 'The rules speak for whoever uses the app (stage 10g)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const keep = await p.ev(`JSON.stringify({ e: state.settings.userExperience ?? null, b: state.settings.userBudget ?? null })`);
  const rules = () => p.ev(`buildAgentRules()`);
  try {
    await p.ev(`(delete state.settings.userExperience, delete state.settings.userBudget, 1)`);
    let r = await rules();
    t.ok('unset, the rules read as before: new to this, small steps; free tools first', /I am new to this and learning by doing\. Go in small steps/.test(r) && /Free first\. Prefer free and open-source tools\. Where a paid option is clearly better, you may suggest it/.test(r) && !/I am a beginner|My money is tight/.test(r));
    await p.ev(`(state.settings.userExperience = 'expert', state.settings.userBudget = 'best', 1)`);
    r = await rules();
    t.ok('Experienced and Best for the job change those lines, and agents still ask before anything that costs money', /I am experienced\. Be concise/.test(r) && /best tool for the job, free or paid\. Ask before anything that costs money/.test(r) && !/learning by doing/.test(r));
    await p.ev(`(state.settings.userBudget = 'only', 1)`);
    t.ok('Free only: no paid suggestions, and it says so when a job cannot be done for free', /Use free tools only\. Do not suggest paid tools[\s\S]*tell me so and stop/.test(await rules()));
    await p.ev(`(state.settings.userBudget = 'paid', 1)`);
    t.ok('the earlier "paid" choice reads as Best for the job', /best tool for the job/.test(await rules()));
    await p.ev(`(state.settings.userExperience = 'some', 1)`);
    t.ok('Some: brief explanations of new terms', /I know the basics\. Explain new or unusual terms briefly/.test(await rules()));
    await p.ev(`(openSettings('context'), 1)`); await t.sleep(400);
    t.ok('Settings > About you has Experience and Costs, under "How agents work with you"', !!(await ui.row('Experience')) && !!(await ui.row('Costs')) && /How agents work with you/.test(await p.ev(`$('#setdlg').textContent`)));
    t.ok('the brief no longer asks for your skill level', !/skill level/.test(await p.ev(`$('#setdlg').textContent`)));
  } finally {
    await ui.closeAll();
    const k = JSON.parse(keep);
    await p.ev(`(() => { ${k.e === null ? 'delete state.settings.userExperience' : `state.settings.userExperience = ${J(k.e)}`}; ${k.b === null ? 'delete state.settings.userBudget' : `state.settings.userBudget = ${J(k.b)}`}; persistSettings(); syncAgentRules(); return true; })()`);
  }
};
