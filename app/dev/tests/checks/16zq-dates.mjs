// One date rule everywhere (step 18c, the maintainer's yes 2026-11-29; mock-up [design reference removed]):
// src/01b-dates.js draws every date the app shows. UK order, the 24-hour clock, the year only when it is not this year.
export const title = 'Dates and times (one rule)';
export const needsApp = true;
export default async (t) => {
  const r = JSON.parse(await t.page.ev(`(() => {
    const now = new Date(), y = now.getFullYear(), at = (d, h, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    const older = new Date(y, now.getMonth() === 8 ? 7 : 8, 21, 14, 5).getTime(), lastYear = new Date(y - 1, 8, 21, 14, 5).getTime();
    return JSON.stringify({ justNow: dateText(Date.now() - 5000), today: dateText(at(now, 9, 7)), yest: dateText(at(yest, 14, 5)), older: dateText(older), lastYear: dateText(lastYear),
      olderAt: whenAt(older), lastYearAt: whenAt(lastYear), headToday: dayHead(Date.now()), headYest: dayHead(at(yest, 10, 0)), full: fullDate(lastYear), iso: isoDay(new Date(2026, 10, 9)), num: fmtNum(12400), y });
  })()`));
  const M = (ms) => new Date(ms).toLocaleDateString('en-GB', { month: 'short' });
  t.ok('under a minute: "Just now"; today: the time; yesterday: "Yesterday, 14:05"', r.justNow === 'Just now' && r.today === '09:07' && r.yest === 'Yesterday, 14:05', JSON.stringify(r));
  t.ok('this year: "21 Sept" (no year); other years: "21 Sept 2025"', /^21 [A-Z][a-z]+$/.test(r.older) && /^21 Sept? \d{4}$/.test(r.lastYear) && r.lastYear.endsWith(String(r.y - 1)), JSON.stringify([r.older, r.lastYear, M(0)]));
  t.ok('where the time matters: "21 Sept, 14:05"', /^21 [A-Z][a-z]+, 14:05$/.test(r.olderAt) && /^21 Sept? \d{4}, 14:05$/.test(r.lastYearAt), JSON.stringify([r.olderAt, r.lastYearAt]));
  t.ok('group headings: Today, Yesterday; hover: the full date', r.headToday === 'Today' && r.headYest === 'Yesterday' && /^[A-Z][a-z]+day 21 September \d{4}, 14:05$/.test(r.full), JSON.stringify([r.headToday, r.headYest, r.full]));
  t.ok('a file name day is 2026-11-09; numbers are 12,400', r.iso === '2026-11-09' && r.num === '12,400');
};
