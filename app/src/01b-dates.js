// ---------- dates, times and numbers: one rule everywhere (step 18c, the maintainer's yes 2026-11-29) ----------
// Mock-up: [design reference removed]. UK order, the 24-hour clock, the year only when it is not this
// year, the full date on hover. Every date the app shows goes through these, so they cannot drift apart again (the drift
// check counts any other toLocale… call).
//   dateText(t)     Just now · 14:05 (today) · Yesterday, 14:05 · 21 Sept · 21 Sept 2025
//   whenAt(t)   the same, with the time on older dates too: 21 Sept, 14:05 · 21 Sept 2025, 14:05
//   dayHead(t)  group headings: Today · Yesterday · Monday 21 September (· 2025 when another year)
//   fullDate(t) for hover tips: Monday 21 September 2026, 14:05
//   clock(t)    14:05      isoDay(t)  2026-11-29 (for file names)      fmtNum(n)  12,400
const DT = (t) => (t instanceof Date ? t : new Date(t));
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const daysAgo = (d) => { const n = new Date(), s = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()); return Math.round((s(n) - s(d)) / 864e5); };
const clock = (t) => DT(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayMonth = (d) => d.toLocaleDateString('en-GB', d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
function dateText(t) {
  const d = DT(t); if (isNaN(d)) return '';
  if (Date.now() - d < 60000 && Date.now() >= d) return 'Just now';
  const ago = daysAgo(d);
  if (ago === 0) return clock(d);
  if (ago === 1) return 'Yesterday, ' + clock(d);
  return dayMonth(d);
}
function whenAt(t) {
  const d = DT(t); if (isNaN(d)) return '';
  const ago = daysAgo(d);
  return ago === 0 || ago === 1 ? dateText(d) : dayMonth(d) + ', ' + clock(d);
}
function dayHead(t) {
  const d = DT(t), ago = daysAgo(d);
  if (ago === 0) return 'Today'; if (ago === 1) return 'Yesterday';
  return longDay(d, d.getFullYear() !== new Date().getFullYear());
}
// "Monday 21 September 2026" (no comma after the day's name, as the mock-up; en-GB on its own adds one)
const longDay = (d, year) => d.toLocaleDateString('en-GB', { weekday: 'long' }) + ' ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
const fullDate = (t) => { const d = DT(t); return isNaN(d) ? '' : longDay(d, true) + ', ' + clock(d); };
const isoDay = (t = Date.now()) => { const d = DT(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtNum = (n) => Number(n || 0).toLocaleString('en-GB');
