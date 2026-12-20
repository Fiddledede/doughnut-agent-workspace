// ---------- the terminal library (xterm.js, MIT): the one file that uses it ----------
// Everything else talks to the small object newTerminal() returns, so swapping the library means changing only this
// file. Its script and style sheet load on first use, so the app (and every picture window) starts without them.
const TERM_FILES = { css: 'node_modules/@xterm/xterm/css/xterm.css', js: ['node_modules/@xterm/xterm/lib/xterm.js', 'node_modules/@xterm/addon-fit/lib/addon-fit.js'] };
let termLib = null, termLibState = 'not needed yet';   // termLib: a promise, the library loaded; termLibState: for the debug report
const termClass = () => (typeof window.Terminal === 'function' ? window.Terminal : window.Terminal && window.Terminal.Terminal);
function loadTerminalLib() {
  if (!termLib) {
    const add = (tag, attrs) => new Promise((res, rej) => {
      const x = document.createElement(tag); Object.assign(x, attrs);
      x.onload = res; x.onerror = () => { x.remove(); rej(new Error('could not find ' + (attrs.src || attrs.href))); };
      if (tag === 'link') document.head.insertBefore(x, document.querySelector('link[rel="stylesheet"]'));   // before styles.css, so the app's own terminal styles still win
      else document.head.append(x);
    });
    termLib = (async () => {
      if (!document.querySelector(`link[href="${TERM_FILES.css}"]`)) await add('link', { rel: 'stylesheet', href: TERM_FILES.css });
      for (const src of TERM_FILES.js) if (!document.querySelector(`script[src="${src}"]`)) await add('script', { src });
      if (!termClass() || !window.FitAddon) throw new Error('the library loaded but did not set itself up');
      termLibState = 'loaded';
    })();
    termLib.catch((e) => { termLib = null; termLibState = 'failed: ' + e.message; });   // try again next time, after an install
  }
  return termLib.catch((e) => { throw new Error('Agent sessions cannot be shown without it. In a PowerShell window in the app\'s folder, run:\nnpm install @xterm/xterm @xterm/addon-fit\n\n(' + e.message + ')'); });
}

// A terminal drawn in box. o: theme (colours), mouseSelect (ignore programs that take over the mouse, so selecting text
// always works), readClipboard() and writeClipboard(text) (the app's own clipboard, through the background process),
// newline (what Shift+Enter sends, if the program has a new-line key; otherwise Shift+Enter is a plain Enter).
async function newTerminal(box, o) {
  await loadTerminalLib();
  const T = termClass(), term = new T({ cursorBlink: true, fontFamily: '"Cascadia Mono", Consolas, monospace', fontSize: 13, theme: o.theme });
  const fit = new window.FitAddon.FitAddon(); term.loadAddon(fit);
  term.open(box);
  try { fit.fit(); } catch { /* sized later */ }
  const dataFns = []; term.onData((d) => dataFns.forEach((f) => f(d)));
  // Copy and paste, like Windows Terminal: Ctrl+C copies when text is selected (otherwise it stops the program as usual),
  // Ctrl+Shift+C always copies, and Ctrl+V or Ctrl+Shift+V pastes. If the clipboard holds no text (for example a picture), Ctrl+V is passed on to the program.
  const copySel = () => { if (!term.hasSelection()) return false; o.writeClipboard(term.getSelection()); term.clearSelection(); return true; };
  term.attachCustomKeyEventHandler((e) => {
    // Shift+Enter: a new line instead of sending, for agents whose profile says how (o.newline). Claude Code reads Esc+Enter
    // as a new line, which is what its /terminal-setup makes VS Code send (the maintainer's keybindings.json, 2026-11-07); a plain Enter sent the prompt early.
    if (o.newline && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey) { if (e.type === 'keydown') { e.preventDefault(); dataFns.forEach((f) => f(o.newline)); } return false; }
    if (e.type !== 'keydown' || !e.ctrlKey || e.altKey) return true;
    const k = e.key.toLowerCase();
    // preventDefault matters: otherwise the browser also does its own "copy" of the terminal's hidden text box, which is empty, and wipes what we just copied
    if (k === 'c') { if (copySel()) { e.preventDefault(); return false; } return e.shiftKey ? false : true; }
    if (k === 'v') {
      e.preventDefault();
      o.readClipboard().then((t) => { if (t) term.paste(t); else if (!e.shiftKey) dataFns.forEach((f) => f('\x16')); }).catch(() => {});
      return false;
    }
    return true;
  });
  // Many command-line programs ask the terminal to take over the mouse, which stops you selecting text to copy.
  // Unless you turn this off in Settings, those requests are ignored so selecting with the mouse always works.
  // The scroll wheel still goes to a program that asked for the mouse (Claude Code scrolls its own conversation that way):
  // without this, the terminal turns the wheel into arrow keys, which step through earlier prompts (a regression test, 2026-10-21).
  // Shift + wheel scrolls the terminal itself.
  if (o.mouseSelect) {
    const MOUSE = [1000, 1001, 1002, 1003, 1005, 1006, 1015], wants = { mouse: false, sgr: false };
    const note = (params, on) => { params.forEach((n) => { if (n >= 1000 && n <= 1003) wants.mouse = on; if (n === 1006) wants.sgr = on; }); };
    try {
      term.parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => { if (!(params.length > 0 && params.every((n) => MOUSE.includes(n)))) return false; note(params, true); return true; });
      term.parser.registerCsiHandler({ prefix: '?', final: 'l' }, (params) => { note(params, false); return false; });
      term.attachCustomWheelEventHandler((e) => {
        if (!wants.mouse || e.shiftKey || !e.deltaY) return true;
        const r = box.getBoundingClientRect(), col = Math.max(1, Math.min(term.cols, Math.floor((e.clientX - r.left) / Math.max(1, r.width) * term.cols) + 1)), row = Math.max(1, Math.min(term.rows, Math.floor((e.clientY - r.top) / Math.max(1, r.height) * term.rows) + 1));
        const b = e.deltaY < 0 ? 64 : 65, seq = wants.sgr ? `\x1b[<${b};${col};${row}M` : '\x1b[M' + String.fromCharCode(32 + b, 32 + col, 32 + row);
        dataFns.forEach((f) => f(seq)); e.preventDefault(); return false;
      });
    } catch { /* older terminal library: nothing to do */ }
  }
  return {
    get cols() { return term.cols; }, get rows() { return term.rows; },
    write: (d) => term.write(d), paste: (t) => term.paste(t), focus: () => term.focus(), fit: () => fit.fit(), dispose: () => term.dispose(),
    setTheme: (t) => { term.options.theme = t; },
    // for the conversation view's message box (10i-conversation.js): whether the program takes a paste as one piece
    // ("bracketed paste", so its line ends do not send early), and the text on the terminal's screen right now
    get pasteSafe() { try { return !!term.modes.bracketedPasteMode; } catch { return false; } },
    screenLines: () => { try { const b = term.buffer.active, out = []; for (let i = b.baseY; i < b.baseY + term.rows; i++) { const l = b.getLine(i); if (l) out.push(l.translateToString(true)); } return out; } catch { return []; } },
    onData: (fn) => dataFns.push(fn),   // what is typed or pasted, to send to the program
    onResize: (fn) => term.onResize(({ cols, rows }) => fn(cols, rows))
  };
}
