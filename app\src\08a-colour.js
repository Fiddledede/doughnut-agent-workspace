// ---------- colour: a whole theme from a few colours (feature area, agreed with the maintainer 2026-11-15) ----------
// A theme names a few colours (its "seed": background, text, quiet text, accent, second colour, and optionally good, caution,
// alert, the "changed" dot); COLOUR.themeVars() works out the rest. For each role (neutral, accent, second, good, caution,
// alert) it builds 12 steps in OKLCH, the perceptual colour space where equal lightness steps look equal: 1-2 backgrounds,
// 3-5 a control at rest, hover and pressed, 6-8 borders (8 is the focus ring), 9-10 the solid colour and its hover, 11 quiet
// text, 12 main text (after Radix Colors' scale and Linear's three-value themes). Text steps are pushed lighter or darker until
// they pass WCAG 2's 4.5:1 and APCA's Lc 60 on steps 1 to 3, so no theme, and no custom theme, can come out unreadable.
// It also gives the colours the stylesheet has always used (--bg, --card, --line, --muted, --accent-ink…), so every screen
// keeps working. Research and numbers: design notes mock-up: step-10-research-plan.md, section 8.
const COLOUR = (() => {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), unlin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  // '#rgb', '#rrggbb', 'hsl(h s% l%)' or 'hsl(h, s%, l%)' -> [r, g, b] from 0 to 1; anything else throws
  function parse(s) {
    s = String(s || '').trim(); let m;
    if ((m = /^#([0-9a-f]{6})$/i.exec(s))) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    if ((m = /^#([0-9a-f]{3})$/i.exec(s))) return [...m[1]].map((x) => parseInt(x + x, 16) / 255);
    if ((m = /^hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/i.exec(s))) {
      const h = +m[1], S = Math.min(+m[2], 100) / 100, l = Math.min(+m[3], 100) / 100, k = (n) => (n + h / 30) % 12, a = S * Math.min(l, 1 - l);
      return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))));
    }
    throw new Error(`"${s}" is not a colour (use #rrggbb or hsl(…))`);
  }
  function toOk(rgb) {
    const [r, g, b] = rgb.map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L, C: Math.hypot(A, B), H: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
  }
  function okRaw(L, C, H) {
    const A = C * Math.cos(H * Math.PI / 180), B = C * Math.sin(H * Math.PI / 180);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  function fromOk(L, C, H) {   // back to sRGB, lowering the colourfulness until it fits the screen's colours
    L = Math.max(0, Math.min(1, L)); let lo = 0, hi = C, rgb = okRaw(L, C, H);
    if (rgb.some((v) => v < 0 || v > 1)) { for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2, t = okRaw(L, mid, H); if (t.some((v) => v < 0 || v > 1)) hi = mid; else lo = mid; } rgb = okRaw(L, lo, H); }
    return rgb.map((v) => Math.max(0, Math.min(1, unlin(Math.max(0, Math.min(1, v))))));
  }
  const hex = (rgb, alpha) => '#' + rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('') + (alpha == null ? '' : Math.round(alpha * 255).toString(16).padStart(2, '0'));
  const lum = (rgb) => rgb.reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * lin(v), 0);
  const wcag = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function apca(txt, bg) {   // APCA-W3 0.0.98G; the size of the result is what matters (Lc 60 for text)
    const ys = (c) => { const y = c.reduce((s, v, i) => s + [0.2126729, 0.7151522, 0.072175][i] * v ** 2.4, 0); return y < 0.022 ? y + (0.022 - y) ** 1.414 : y; };
    const t = ys(txt), b = ys(bg);
    if (b > t) { const S = (b ** 0.56 - t ** 0.57) * 1.14; return S < 0.1 ? 0 : (S - 0.027) * 100; }
    const S = (b ** 0.65 - t ** 0.62) * 1.14; return S > -0.1 ? 0 : -(S + 0.027) * 100;
  }
  const modeOf = (bg) => (lum(parse(bg)) < 0.18 ? 'dark' : 'light');
  // steps 1-8 as lightness offsets from the background: dark themes rise; light themes' cards are lighter than their background
  // (Stone), so they rise first, then the borders darken
  const OFF = { dark: [0, 0.03, 0.06, 0.09, 0.12, 0.15, 0.2, 0.26], light: [0, 0.035, 0.065, 0.045, 0.02, -0.08, -0.13, -0.2] };
  const TINT = [0.1, 0.16, 0.26, 0.35, 0.45, 0.58, 0.77, 0.96];
  const DEFAULTS = { dark: { ok: '#7fc8a0', warn: '#e6b866', bad: '#e58a8a', dot: '#f2c94c' }, light: { ok: '#2f6a3f', warn: '#7a5208', bad: '#9c3a2b', dot: '#d97706' } };
  const ON_DARK = [0.09, 0.08, 0.1];
  const onColour = (c) => (wcag(c, [1, 1, 1]) >= wcag(c, ON_DARK) ? [1, 1, 1] : ON_DARK);
  // seed -> { mode, scales, vars } (vars: every CSS variable the theme sets)
  function build(seed, mode, strong) {   // strong: edges you cannot miss (High contrast)
    mode = mode || modeOf(seed.bg); const dark = mode === 'dark', dir = dark ? 1 : -1, off = OFF[mode], def = DEFAULTS[mode];
    const base = toOk(parse(seed.bg)), nC = Math.min(base.C, 0.03), text = toOk(parse(seed.text));
    const muted = seed.muted ? toOk(parse(seed.muted)) : { L: (base.L + text.L) / 2, C: nC, H: base.H };
    const back = off.slice(0, 3).map((o) => fromOk(base.L + o, nC, base.H));
    const passes = (rgb, ratio, lc) => back.every((b) => wcag(rgb, b) >= ratio && Math.abs(apca(rgb, b)) >= lc);
    const solve = (L, C, H, ratio, lc) => { for (let i = 0; i < 100; i++) { const c = fromOk(L, C, H); if (passes(c, ratio, lc)) return c; L += dir * 0.01; if (L > 1 || L < 0) break; } return fromOk(dark ? 0.99 : 0.1, C, H); };
    const scale = (key, colour) => {
      const c = key === 'n' ? { L: base.L, C: nC, H: base.H } : toOk(parse(colour));
      const steps = off.map((o, i) => fromOk(base.L + o, key === 'n' ? nC : Math.min(c.C * TINT[i], c.C), key === 'n' ? base.H : c.H));
      const nine = key === 'n' ? fromOk(dark ? 0.62 : 0.5, nC, base.H) : parse(colour), n9 = toOk(nine);
      steps.push(nine, fromOk(n9.L + dir * 0.05, n9.C, n9.H));
      if (key === 'n') steps.push(solve(muted.L, Math.min(muted.C, 0.04), muted.H, 4.5, 60), solve(text.L, text.C, text.H, 7, 75));
      else { const s11 = solve(n9.L, Math.min(n9.C, 0.16), n9.H, 4.5, 60); steps.push(s11, solve(toOk(s11).L, Math.min(n9.C, 0.12) * 0.7, n9.H, 7, 75)); }
      return steps;
    };
    const S = { n: scale('n'), a: scale('a', seed.accent), s: scale('s', seed.second || seed.accent), ok: scale('ok', seed.ok || def.ok), warn: scale('warn', seed.warn || def.warn), bad: scale('bad', seed.bad || def.bad) };
    const at = (dL, C = nC, H = base.H) => hex(fromOk(base.L + dL, C, H));
    const v = {};
    for (const [k, steps] of Object.entries(S)) steps.forEach((c, i) => { v[`--${k}${i + 1}`] = hex(c); });
    for (const k of ['a', 's', 'ok', 'warn', 'bad']) v[`--on-${k}9`] = hex(onColour(S[k][8]));
    // the stylesheet's long-standing names, kept close to how each theme looked before
    Object.assign(v, dark
      ? { '--field': at(-0.015), '--bg': hex(parse(seed.bg)), '--panel': at(0.012), '--card': at(0.035), '--raised': at(0.065), '--line': at(0.09), '--scroll': at(0.12) }
      : { '--field': at(Math.min(0.1, 0.985 - base.L)), '--bg': hex(parse(seed.bg)), '--panel': at(0.025), '--card': at(0.06), '--raised': at(-0.03), '--line': at(-0.08), '--scroll': at(-0.11) });
    if (strong) Object.assign(v, { '--line': at(dir * 0.45), '--scroll': at(dir * 0.5) });
    Object.assign(v, { '--text': hex(S.n[11]), '--muted': hex(S.n[10]), '--accent': hex(S.a[8]), '--accent-ink': hex(S.a[10]), '--accent-dark': hex(onColour(S.a[8])),
      '--secondary': hex(S.s[10]), '--ok': hex(S.ok[10]), '--warn': hex(S.warn[10]), '--bad': hex(S.bad[10]),
      '--dot': hex(parse(seed.dot || def.dot)), '--dotring': dark ? 'transparent' : hex(S.n[11]),
      '--termbg': dark ? at(-0.012) : hex(fromOk(0.3, nC, base.H)), '--termfg': dark ? hex(S.n[11]) : hex(fromOk(0.93, nC, base.H)), '--termsel': hex(parse(seed.accent), 0.3) });
    // eight colours for kinds of file (stage 10c, a regression test: a picture and a code file shared one colour): hues spread evenly from
    // the accent's, each pushed until it reads as text on the backgrounds. Same colour means same family, and the icon or word
    // always says the kind too (colour never alone)
    const ah = toOk(parse(seed.accent)).H;
    for (let i = 0; i < 8; i++) { const h = (ah + 22.5 + i * 45) % 360; v[`--cat${i + 1}`] = hex(solve(dark ? 0.72 : 0.5, dark ? 0.13 : 0.17, h, 4.5, 60)); }   // offset from the accent, which links use
    // code boxes (design pass: "code boxes in Stone", the maintainer 2026-10-21): light themes show code on the terminal's dark colour, with
    // syntax colours re-made light enough to read there; dark themes keep code on their input colour
    if (dark) Object.assign(v, { '--code-bg': v['--field'], '--code-fg': v['--text'], '--code-muted': v['--muted'], '--code-a': v['--accent'], '--code-s': v['--secondary'], '--code-ok': v['--ok'], '--code-warn': v['--warn'], '--code-line': v['--line'] });
    else {
      const lite = (rgb, L = 0.83) => { const o = toOk(rgb); return hex(fromOk(L, Math.min(o.C, 0.13), o.H)); };
      Object.assign(v, { '--code-bg': v['--termbg'], '--code-fg': v['--termfg'], '--code-muted': hex(fromOk(0.7, nC, base.H)), '--code-a': lite(S.a[8]), '--code-s': lite(S.s[8]), '--code-ok': lite(S.ok[8]), '--code-warn': lite(S.warn[8]), '--code-line': hex(fromOk(0.38, nC, base.H)) });
    }
    // the surface layer (agreed 2026-11-15): a soft glow from the accent for the launch page and a faint sheen on cards; many
    // stops along an ease-in-out curve so the fade never shows bands. Never behind running text; styles.css turns it off in
    // Windows high contrast and in High contrast's own plain look.
    const ease = (x) => -(Math.cos(Math.PI * x) - 1) / 2, mix = (p, q, k) => p.map((x, i) => x + (q[i] - x) * k);
    const bgc = parse(seed.bg), glowFrom = S.a[dark ? 2 : 1];   // step 3 on dark, step 2 on light: a hint, not a wash (stage 10a pictures: Ember's was too strong)
    v['--g-glow'] = `radial-gradient(120% 85% at 12% 0%, ${Array.from({ length: 9 }, (_, i) => `${hex(mix(glowFrom, bgc, ease(i / 8)))} ${Math.round(i / 8 * 100)}%`).join(', ')})`;
    v['--g-sheen'] = `linear-gradient(180deg, ${Array.from({ length: 5 }, (_, i) => `#ffffff${Math.round((1 - ease(i / 4)) * (dark ? 0.035 : 0.28) * 255).toString(16).padStart(2, '0')} ${i * 15}%`).join(', ')}, transparent 60%)`;
    return { mode, scales: S, vars: v };
  }
  // a theme given as the full list of colours (the format before stage 10a, still taken from plugins): its seed is read from them
  const seedFromVars = (vars) => ({ bg: vars['--bg'], text: vars['--text'], muted: vars['--muted'], accent: vars['--accent'], second: vars['--secondary'], ok: vars['--ok'], warn: vars['--warn'], bad: vars['--bad'], dot: vars['--dot'] });
  return { parse, build, seedFromVars, modeOf, wcag, apca, hex, toOk, fromOk };
})();
