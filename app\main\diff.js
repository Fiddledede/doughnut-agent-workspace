// Comparing two versions of a text (feature area, page history). The only file that uses jsdiff (npm "diff", BSD-3-Clause,
// pinned in package-lock.json; https://github.com/kpdecker/jsdiff), so it can be swapped by changing this file alone.
const Diff = require('diff');

// Lines added and removed, for the one-line summary of a version ("+2 −1 lines")
function lineCounts(a, b) {
  let add = 0, rem = 0;
  for (const p of Diff.diffLines(String(a || ''), String(b || ''))) { if (p.added) add += p.count; else if (p.removed) rem += p.count; }
  return { add, rem };
}
// The changes from a to b as parts { t: text, a: added, r: removed }: whole lines first, then words inside a changed
// line, so one changed word does not mark the whole line
function parts(a, b) {
  const out = [], lines = Diff.diffLines(String(a || ''), String(b || ''));
  for (let i = 0; i < lines.length; i++) {
    const p = lines[i], q = lines[i + 1];
    if (p.removed && q && q.added) {
      for (const w of Diff.diffWordsWithSpace(p.value, q.value)) out.push({ t: w.value, a: !!w.added, r: !!w.removed });
      i++;
    } else out.push({ t: p.value, a: !!p.added, r: !!p.removed });
  }
  return out;
}
// Takes back one change (from before to after) in a text that has changed again since (now): the change is turned round
// and applied to now. Gives the result, or null when later changes touch the same lines, so it cannot be done safely.
// Tried with two lines of surrounding text first (the surest place), then fewer, since a neighbouring line may have
// changed since; never with mismatches allowed.
function takeBack(before, after, now) {
  for (const context of [2, 1, 0]) {
    const r = Diff.applyPatch(String(now), Diff.structuredPatch('page', 'page', String(after), String(before), '', '', { context }));
    if (r !== false) return r;
  }
  return null;
}

// Two texts side by side (code projects, step 17): rows { a, b, an, bn, k } with the left and right line and their numbers;
// k is same, del (left only), add (right only) or chg (both, different). Long unchanged stretches fold to a { skip: n } row,
// keeping `context` lines either side. A missing side (a new or deleted file) is an empty text.
function sideBySide(a, b, context = 3) {
  const rows = []; let an = 0, bn = 0;
  const lines = (v) => { const l = String(v).split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
  const all = Diff.diffLines(String(a || ''), String(b || ''));
  for (let i = 0; i < all.length; i++) {
    const p = all[i], q = all[i + 1];
    if (p.removed && q && q.added) {
      const l = lines(p.value), r = lines(q.value);
      for (let j = 0; j < Math.max(l.length, r.length); j++) rows.push({ a: l[j] ?? null, b: r[j] ?? null, an: j < l.length ? ++an : 0, bn: j < r.length ? ++bn : 0, k: j < l.length && j < r.length ? 'chg' : j < l.length ? 'del' : 'add' });
      i++;
    } else if (p.removed) lines(p.value).forEach((t) => rows.push({ a: t, b: null, an: ++an, bn: 0, k: 'del' }));
    else if (p.added) lines(p.value).forEach((t) => rows.push({ a: null, b: t, an: 0, bn: ++bn, k: 'add' }));
    else {
      const l = lines(p.value), first = i === 0, last = i === all.length - 1;
      const keepTop = first ? 0 : context, keepEnd = last ? 0 : context;
      if (l.length > keepTop + keepEnd + 2) {
        l.slice(0, keepTop).forEach((t) => rows.push({ a: t, b: t, an: ++an, bn: ++bn, k: 'same' }));
        const n = l.length - keepTop - keepEnd; rows.push({ skip: n }); an += n; bn += n;
        l.slice(l.length - keepEnd).forEach((t) => rows.push({ a: t, b: t, an: ++an, bn: ++bn, k: 'same' }));
      } else l.forEach((t) => rows.push({ a: t, b: t, an: ++an, bn: ++bn, k: 'same' }));
    }
  }
  return rows;
}

Object.assign(module.exports, { lineCounts, parts, sideBySide, takeBack });
