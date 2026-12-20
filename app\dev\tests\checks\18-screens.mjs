// Every screen, checked (feature area, the final design check, the maintainer 2026-11-29): each screen in dev/tests/screens.mjs is
// opened on the test copy and checked for what a person needs to use it: axe-core's WCAG 2.2 AA rules (axe-core, MPL-2.0,
// a test-only tool, never shipped), targets of at least 24px (WCAG 2.5.8), a keyboard sweep (Tab reaches every control,
// focus can be seen and is not hidden under something: 2.1.1, 2.4.7, 2.4.11), things that look clickable but cannot be
// reached by keyboard, and motion that keeps going when Windows asks for less.
// Stage 18a only measures: the findings go to dist/step18/report.json for the review (18b),
// and the check fails only when a screen cannot be opened. 18c turns the counts into ceilings.
// KIT_SHOTS=1 also takes pictures of every screen in Midnight and Stone, one in Windows high contrast (emulated), and
// where every button, field, heading, tag, empty state and date sits, for the contact sheets (dev/contact-sheets.mjs crops them from the pictures).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SCREENS } from '../screens.mjs';
export const title = 'Every screen (accessibility, targets, keyboard)';
export const needsApp = true;

const SHOTS = !!process.env.KIT_SHOTS;
const ONLY = process.env.KIT_SCREEN || '';   // one screen's id, while working on it

// Runs in the window: what the person can reach, and how.
const MEASURE = String.raw`(() => {
  const SEL = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=switch], [role=menuitem], [role=option], [tabindex]:not([tabindex="-1"])';
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const say = (e) => { const t = (e.getAttribute('aria-label') || e.title || e.textContent || e.value || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40); return e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + (t ? ' "' + t + '"' : ''); };
  const inTerm = (e) => !!e.closest('.xterm');
  window.__tour = {
    SEL, vis, say,
    targets(rootSel) {
      const root = (rootSel && document.querySelector(rootSel)) || document.body;
      const els = [...root.querySelectorAll(SEL)].filter((e) => vis(e) && !inTerm(e) && !e.disabled);
      const rects = els.map((e) => e.getBoundingClientRect()), small = [];
      els.forEach((e, i) => {
        const r = rects[i]; if (r.width >= 24 && r.height >= 24) return;
        if (e.tagName === 'A' && getComputedStyle(e).display === 'inline') return;   // a link in a sentence is allowed
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;   // the spacing allowance: a 24px space round it is free
        const clash = rects.some((o, j) => j !== i && !els[j].contains(e) && !e.contains(els[j]) && o.left < cx + 12 && o.right > cx - 12 && o.top < cy + 12 && o.bottom > cy - 12);
        small.push({ what: say(e), w: Math.round(r.width), h: Math.round(r.height), spaced: !clash });
      });
      const mouseOnly = [...root.querySelectorAll('*')].filter((e) => vis(e) && !inTerm(e) && e.tagName !== 'LABEL' && !e.closest('label') && getComputedStyle(e).cursor === 'pointer' &&
        !e.matches(SEL) && !e.closest(SEL) && !e.querySelector(SEL) && !(e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer')).map(say);
      return { count: els.length, small, mouseOnly, list: els.map(say) };
    },
    focused(rootSel) {
      const e = document.activeElement, root = (rootSel && document.querySelector(rootSel)) || document.body;
      if (!e || e === document.body) return { none: true };
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      const probe = document.createElement('i'); probe.style.color = 'var(--accent-ink)'; document.body.append(probe); const ink = getComputedStyle(probe).color; probe.remove();
      probe.style.color = 'var(--a8)'; document.body.append(probe); const ink2 = getComputedStyle(probe).color; probe.remove();
      const box = e.parentElement && e.parentElement.matches(':focus-within') ? getComputedStyle(e.parentElement) : null;   // a search box in a framed box (the board's) lights its frame
      const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' || s.borderTopColor === ink || !!(box && [ink, ink2].includes(box.borderTopColor));   // text boxes show focus as an accent border
      const hit = vis(e) ? document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))) : null;
      return { what: say(e), inRoot: root.contains(e), term: inTerm(e), seen: vis(e), ring, covered: !!hit && hit !== e && !e.contains(hit) && !hit.contains(e) ? say(hit) : '' };
    },
    pieces() {   // for the contact sheets: every kind of part, with where it sits
      const KINDS = { buttons: 'button, [role=button]', fields: 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea', switches: 'input[type=checkbox], input[type=radio], [role=switch]',
        headings: 'h1, h2, h3, h4, dialog > form > b:first-child, .dlgtitle, .sname', tags: '.chip, .tag, .permtag, .cattag, .badge, .pill, [class*="tag"]', empty: '.empty, [class*="empty"]', icons: 'svg.ic', othericons: 'svg:not(.ic)' };
      const out = [], seen = new Set();
      for (const [kind, sel] of Object.entries(KINDS)) for (const e of document.querySelectorAll(sel)) {
        if (!vis(e) || inTerm(e)) continue;
        const r = e.getBoundingClientRect(); if (r.width > 700 || r.height > 160) continue;
        const key = kind + '|' + say(e) + '|' + Math.round(r.width) + 'x' + Math.round(r.height); if (seen.has(key)) continue; seen.add(key);
        const cs = getComputedStyle(e), look = [cs.fontSize, cs.fontWeight, cs.textTransform !== 'none' ? cs.textTransform : '', 'h' + Math.round(r.height), 'r' + cs.borderTopLeftRadius, 'p' + cs.paddingTop + '/' + cs.paddingLeft, cs.backgroundColor, cs.borderTopWidth + ' ' + cs.borderTopColor].join(' ');
        out.push({ kind, what: say(e), look, x: r.left, y: r.top, w: r.width, h: r.height });
        if (kind === 'buttons' && /^[^\w\s]{1,2}$/.test(e.textContent.trim())) out.push({ kind: 'charicons', what: say(e), x: r.left, y: r.top, w: r.width, h: r.height });   // a character standing in for an icon (×, ▾)
      }
      const DATE = /\b(\d{1,2}:\d{2}\b|\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* \d{1,2}\b|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d+ ?(s|sec|min|mins|minutes?|h|hours?|days?) ago|yesterday|today|just now)/i;
      for (const e of document.querySelectorAll('body *')) {
        if (e.children.length || !vis(e) || inTerm(e) || !DATE.test(e.textContent)) continue;
        const r = e.getBoundingClientRect(); if (r.width > 700) continue;
        out.push({ kind: 'dates', what: e.textContent.trim().slice(0, 60), x: r.left, y: r.top, w: r.width, h: r.height });
      }
      return out;
    },
  };
  return 1;
})()`;

export default async (t) => {
  const J = JSON.stringify;
  // The earlier groups deliberately leave projects, pages, cards, notices and test add-ons behind. Measure a known set of
  // screens instead of letting that accumulated state change the number and overlap of controls in this final tour.
  if (!ONLY) { await t.stopApp(); t.freshRun(); await t.start(); }
  const p = t.page;
  const OUT = path.join(t.APP, 'dist', 'step18');
  fs.mkdirSync(OUT, { recursive: true });
  const axeSrc = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  const ready = async () => { if (!(await p.ev(`typeof axe === 'object' && !!window.__tour`))) { await p.ev(axeSrc + ';1'); await p.ev(MEASURE); } };
  const key = async (k, code, vk, shift = false) => {
    const base = { key: k, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 };
    await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  };
  const shot = async (file, clip) => {
    const r = await p.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    const data = r.data || (r.result && r.result.data); if (data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(data, 'base64')); }
  };
  const media = (features) => p.send('Emulation.setEmulatedMedia', { media: '', features });
  const reset = async () => {
    await t.ui.closeAll();
    await p.ev(`(async () => { try { if (typeof closeViewer === 'function') closeViewer(); } catch {} try { if (state.toolId) closeTool(); } catch {} try { if (typeof showBlockSheet === 'function' && blockSheetOn) showBlockSheet(false); } catch {}
      state.drawer = null; state.leftTab = 'files'; state.view = 'board'; try { renderDrawer(); } catch {} try { $('#toasts').replaceChildren(); closeCtx(); } catch {} document.activeElement && document.activeElement.blur && document.activeElement.blur(); return 1; })()`).catch(() => 0);
  };
  const themeKeep = await p.ev(`state.settings.theme || 'midnight'`);
  const report = { when: new Date().toISOString(), screens: [] }, pieces = [];
  const list = SCREENS.filter((s) => !ONLY || s.id === ONLY);
  const failed = [];
  try {
    await p.ev(`(applyTheme('midnight'), 1)`);
    for (const s of list) {
      await reset(); const began = Date.now();
      try { await s.open(p, t); } catch (e) { failed.push(`${s.id} (${e.message})`); continue; }
      await t.sleep(900);
      await ready();
      const root = s.root || '';
      if (root && !(await p.ev(`!!document.querySelector(${J(root)}) && (document.querySelector(${J(root)}).open !== false)`))) { failed.push(`${s.id} (its ${root} did not open)`); continue; }
      const res = { id: s.id, area: s.area, name: s.name };
      // axe-core: WCAG 2.0 to 2.2, A and AA, plus its best practices (kept apart)
      const ax = await p.ev(`axe.run(${root ? `document.querySelector(${J(root)})` : 'document'}, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] })
        .then((r) => r.violations.map((v) => ({ rule: v.id, impact: v.impact, wcag: v.tags.includes('best-practice') ? 'best practice' : v.tags.filter((x) => /^wcag\\d/.test(x)).join(' '), help: v.help, count: v.nodes.length, where: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) })))`).catch((e) => [{ rule: 'axe did not run', help: String(e && e.message) }]);
      res.axe = ax;
      // targets and mouse-only things
      const tg = await p.ev(`__tour.targets(${J(root)})`);
      res.targets = tg.count; res.small = tg.small; res.mouseOnly = tg.mouseOnly;
      // the keyboard sweep: Tab until focus comes back round, leaves the screen or goes into a terminal
      const stops = [], seen = new Set();
      for (let i = 0; i < Math.min(tg.count + 6, 90); i++) {
        await key('Tab', 'Tab', 9); await t.sleep(25);
        const f = await p.ev(`__tour.focused(${J(root)})`);
        if (f.none) { stops.push({ what: '(nothing: focus left the screen)' }); break; }
        if (seen.has(f.what) && stops.length > 1 && f.what === stops[0].what) break;
        seen.add(f.what); stops.push(f);
        if (f.term) break;
      }
      const reached = new Set(stops.map((x) => x.what));
      res.keyboard = { stops: stops.length, noRing: stops.filter((x) => x.what && !x.ring && !x.term).map((x) => x.what), covered: stops.filter((x) => x.covered).map((x) => `${x.what} under ${x.covered}`),
        hidden: stops.filter((x) => x.what && x.seen === false).map((x) => x.what), outside: root ? stops.filter((x) => x.inRoot === false).map((x) => x.what) : [], notReached: tg.list.filter((x) => !reached.has(x)), terminal: stops.some((x) => x.term) };
      // one button order in every pop-up (step 18c): the main action first, Cancel or "no" at the right end
      if (root === '#dlg') res.order = await p.ev(`[...document.querySelectorAll('#dlg .row')].map((r) => [...r.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.textContent.trim())).filter((l) => { const i = l.findIndex((x) => /^(Cancel|Not now|Close|Deny…?)$/.test(x)); return i >= 0 && i !== l.length - 1; }).map((l) => l.join(' | '))`);
      // motion when Windows asks for less
      await media([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await t.sleep(150);
      res.motionLeft = await p.ev(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity).map((a) => (a.effect.target ? __tour.say(a.effect.target) : '?') + ' ' + (a.animationName || ''))`).catch(() => []);
      await media([]);
      res.ms = Date.now() - began; report.screens.push(res); fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
      if (SHOTS) {
        await p.ev(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }), 1)`);   // the keyboard sweep scrolled; pictures start at the top
        for (const th of ['midnight', 'stone']) {
          await p.ev(`(applyTheme(${J(th)}), 1)`); await t.sleep(350);
          await shot(path.join(OUT, 'shots', th, s.id + '.png'));
          if (th === 'midnight') { const vw = await p.ev(`innerWidth`); for (const pc of await p.ev(`__tour.pieces()`)) pieces.push({ ...pc, screen: s.id, vw }); }   // cropped from the picture by the contact sheets
        }
        await p.ev(`(applyTheme('midnight'), 1)`);
        await media([{ name: 'forced-colors', value: 'active' }]); await t.sleep(350);
        await shot(path.join(OUT, 'shots', 'forced-colors', s.id + '.png'));
        await media([]);
      }
    }
  } finally {
    await media([]).catch(() => 0);
    await reset();
    await p.ev(`(applyTheme(${J(themeKeep)}), 1)`).catch(() => 0);
    await p.ev(`(async () => { for (const s of agentState.sessions.filter((x) => x.title === 'Tour')) { try { await closeSession(s.id); } catch {} } await goHome(); return 1; })()`).catch(() => 0);
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  if (SHOTS) fs.writeFileSync(path.join(OUT, 'pieces.json'), JSON.stringify(pieces, null, 1));
  t.ok(`every screen in the tour opened (${list.length - failed.length} of ${list.length})`, !failed.length, failed.join('; '));
  const badOrder = report.screens.filter((r) => r.order && r.order.length).map((r) => `${r.id}: ${r.order.join('; ')}`);
  t.ok('every pop-up puts its main action first and Cancel or "no" at the right end', !badOrder.length, badOrder.join(' / '));
  const sum = (f) => report.screens.reduce((n, r) => n + f(r), 0);
  // ceilings since stage 18c (2026-11-29; at the start of step 18: 93 WCAG problems, 14 small targets, 18 focus stops
  // without a ring, 52 covered, 7 mouse-only): a change that adds one fails. Lower them as more is fixed.
  if (!ONLY) {
    const CEIL = { wcag: 0, small: 3, noRing: 11, covered: 7, mouseOnly: 0 };
    const got = { wcag: sum((r) => r.axe.reduce((n, v) => n + (v.wcag === 'best practice' ? 0 : v.count), 0)), small: sum((r) => r.small.filter((x) => !x.spaced).length),
      noRing: sum((r) => r.keyboard.noRing.length), covered: sum((r) => r.keyboard.covered.length), mouseOnly: sum((r) => r.mouseOnly.length) };
    t.ok(`accessibility within its ceilings: ${Object.entries(got).map(([k, v]) => `${k} ${v}/${CEIL[k]}`).join(', ')}`, Object.entries(got).every(([k, v]) => v <= CEIL[k]), JSON.stringify(got));
  }
  t.ok(`measured (not yet judged; stage 18b): ${sum((r) => r.axe.reduce((n, v) => n + (v.wcag === 'best practice' ? 0 : v.count), 0))} WCAG problems from axe-core, ${sum((r) => r.small.filter((x) => !x.spaced).length)} targets under 24px, ` +
    `${sum((r) => r.keyboard.noRing.length)} focus stops without a visible ring, ${sum((r) => r.keyboard.covered.length)} covered, ${sum((r) => r.mouseOnly.length)} mouse-only clickables; report in dist/step18`, true);
};
