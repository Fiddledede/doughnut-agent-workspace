// The design system has not drifted (feature area, the final design check, the maintainer 2026-11-29): the agreed sizes, corners,
// motion and date formats (design notes section 2) are counted in the screen code. Each count has a
// ceiling, today's number: a change that adds one more fails, and the fixes in stage 18c lower the ceilings towards 0.
// When a count drops below its ceiling the check says so, so the ceiling can be lowered in the same commit.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Design system drift';
export const always = true;

// Ceilings, measured 2026-11-29 (stage 18a). Lower them as 18c fixes things; never raise one without the maintainer's yes.
const CEILING = {
  'text under 12px': 2,   // 2026-11-29: only the theme maker's miniature preview, drawn small on purpose
  'corners not 4px, 8px or round': 5,   // the conversation bubble's 2px tail corner and the miniature previews (theme maker, project style tiles)
  'corners written as numbers, not --r-ctl, --r-box or --r-round': 0,
  'transitions timed by numbers, not --t-fast, --t-base or --t-slow': 0,
  'dates and times formatted outside the one date helper': 1,   // the Resources plugin's ISO day stamp (2026-11-29), not a date people read
  'pop-ups opened outside the shared pop-up helpers': 26,
  'failures shown as a hint or a pop-up instead of the red problem message': 0,
  'close buttons typed as × instead of the X icon': 0,
};

export default async (t) => {
  const APP = t.APP, read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
  const screenFiles = [...fs.readdirSync(path.join(APP, 'src')).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f),
    ...fs.readdirSync(path.join(APP, 'plugins')).filter((d) => fs.existsSync(path.join(APP, 'plugins', d, 'plugin.js'))).map((d) => `plugins/${d}/plugin.js`)];
  const css = read('styles.css'), code = screenFiles.map((f) => [f, read(f)]);
  const all = [['styles.css', css], ...code];
  const where = (list, re, keep = () => true) => {
    const hits = [];
    for (const [f, text] of list) text.split('\n').forEach((line, i) => { for (const m of line.matchAll(re)) if (keep(m, f, line)) hits.push(`${f}:${i + 1}`); });
    return hits;
  };
  const found = {
    'text under 12px': where(all, /font(?:-size)?:[^;"'`]*?\b(\d+(?:\.\d+)?)px/g, (m) => Number(m[1]) < 12),
    'corners not 4px, 8px or round': where([['styles.css', css]], /border-radius:\s*([^;}]+)/g, (m) => m[1].trim().split(/\s+/).some((v) => /^\d/.test(v) && !['0', '4px', '8px', '999px', '50%'].includes(v))),
    'corners written as numbers, not --r-ctl, --r-box or --r-round': where([['styles.css', css]], /border-radius:\s*(4px|8px|999px)\b/g),
    'transitions timed by numbers, not --t-fast, --t-base or --t-slow': where([['styles.css', css]], /transition:[^;}]*?\b\d+(?:\.\d+)?m?s\b/g),
    'dates and times formatted outside the one date helper': where(code, /toLocale(?:Date|Time)?String\(|\bwhenText\(/g, (m, f) => f !== 'src/01b-dates.js'),
    'pop-ups opened outside the shared pop-up helpers': where(code, /\.showModal\(\)/g, (m, f) => f !== 'src/02-dialogs.js'),
    // step 18c: one way of saying something went wrong, the red problem message (problemToast), never a hint or a pop-up
    'failures shown as a hint or a pop-up instead of the red problem message': where(code, /\b(?:hint|notice|confirmBox)\((['`])(?:[^'`]{0,40}\b[Cc]ould not\b|That will not work)/g),
    // step 18c: a close button is the app's X icon (xBtn in 01-core.js), never a typed ×
    'close buttons typed as × instead of the X icon': where([...code, ['index.html', read('index.html')]], /el\('button', '[^']*', '×'\)|>×<\/button>/g),
  };
  for (const [name, hits] of Object.entries(found)) {
    const cap = CEILING[name], n = hits.length;
    t.ok(`${name}: ${n} (ceiling ${cap})${n < cap ? `; lower the ceiling to ${n}` : ''}`, n <= cap, n > cap ? hits.slice(0, 12).join(', ') : '');
  }
};
