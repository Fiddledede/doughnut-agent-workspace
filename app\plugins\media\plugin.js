// Media: richer cards for video, sound, PDF and font files, through the "card" doorway. The formats are the ones the app's own
// Electron plays (tested 21 October 2026); others (MOV, AVI…) keep the plain file card, with "Open in its program".
doughnut.register('media', (d) => {
  // a file that fails to load (missing, or a codec Windows lacks) gets a plain message and the usual buttons
  const failed = (item, box, ui, what) => { box.replaceChildren(ui.el('div', 'cname', ui.name(item)), ui.el('div', 'filesub', `This ${what} could not be played here. Try its own program.`), ui.actions(item)); };

  d.cards.add({
    id: 'video', name: 'Video', exts: ['mp4', 'm4v', 'webm', 'mkv'], height: (w) => w * 0.5625 + 30,
    render(item, box, ui) {
      const v = ui.el('video', 'cardvideo'); v.controls = true; v.preload = 'metadata'; v.src = ui.url(item);
      v.addEventListener('error', () => failed(item, box, ui, 'video'), { once: true });
      box.append(v, ui.el('div', 'cname', ui.name(item)));
    }
  });
  // Sound: a player, with a waveform drawn by the app itself (no library). The waveform's loud and quiet parts are worked
  // out once per file and kept while the app runs; click it to jump there. Very large files (over 40 MB) skip the waveform.
  // The player is the app's own (play, time, volume, and a position bar when there is no waveform): Chromium's built-in one hides
  // its position bar in a narrow card, leaving a dot (the maintainer, 2026-11-06).
  const svg = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;   // drawn, so they sit centred (a ▶ character does not)
  const ICONS = { play: svg('M5 2.5v11l9-5.5z'), pause: svg('M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z'),
    volume: svg('M2 6h3l4-3.5v11L5 10H2zM11 5.2a4 4 0 0 1 0 5.6l-.9-.9a2.7 2.7 0 0 0 0-3.8zM12.8 3.4a6.5 6.5 0 0 1 0 9.2l-.9-.9a5.2 5.2 0 0 0 0-7.4z'),
    muted: svg('M2 6h3l4-3.5v11L5 10H2zM10.6 5.7l1.4 1.4 1.4-1.4.9.9-1.4 1.4 1.4 1.4-.9.9-1.4-1.4-1.4 1.4-.9-.9L11.1 8 9.7 6.6z') };
  const clock = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
  const peaksCache = new Map();   // file -> peaks (0..1), 200 of them
  let decoder = null;
  async function peaksOf(item, ui) {
    if (peaksCache.has(item.file)) return peaksCache.get(item.file);
    const buf = await ui.bytes(item); if (buf.byteLength > 40 * 1048576) return null;
    decoder = decoder || new OfflineAudioContext(1, 1, 44100);
    const audio = await decoder.decodeAudioData(buf), ch = audio.getChannelData(0), n = 200, step = Math.max(1, Math.floor(ch.length / n)), peaks = [];
    for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step, e = Math.min(ch.length, j + step); j < e; j += 4) m = Math.max(m, Math.abs(ch[j])); peaks.push(m); }
    const top = Math.max(...peaks, 0.001), out = peaks.map((x) => x / top);
    peaksCache.set(item.file, out); return out;
  }
  function drawWave(cv, peaks, done, ui) {
    const w = cv.clientWidth || 200, h = cv.clientHeight || 44, dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    const bw = w / peaks.length, played = ui.colour('accent-ink') || '#c66', rest = ui.colour('muted') || '#888';
    peaks.forEach((p, i) => { const bh = Math.max(1, p * (h - 4)); g.fillStyle = i / peaks.length < done ? played : rest; g.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw - 1), bh); });
  }
  d.cards.add({
    id: 'sound', name: 'Sound', exts: ['mp3', 'wav', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac'], height: () => 140,
    render(item, box, ui) {
      const a = ui.el('audio', 'cardaudio'); a.preload = 'metadata'; a.src = ui.url(item);
      a.addEventListener('error', () => failed(item, box, ui, 'sound'), { once: true });
      const cv = ui.el('canvas', 'cardwave'); cv.title = 'Click to play from here';
      const bar = ui.el('div', 'cardplay'), play = ui.el('button'), seek = ui.el('input', 'cardseek'), time = ui.el('span', 'cardtime', '0:00');
      play.type = 'button'; seek.type = 'range'; seek.min = '0'; seek.max = '1000'; seek.value = '0'; seek.hidden = true; seek.setAttribute('aria-label', 'Position');
      const vol = ui.el('span', 'cardvol'), mute = ui.el('button', 'cardmute'), level = ui.el('input');
      mute.type = 'button'; level.type = 'range'; level.min = '0'; level.max = '100'; level.value = '100'; level.setAttribute('aria-label', 'Volume');
      vol.append(mute, level); bar.append(play, time, vol, seek);
      box.append(ui.el('div', 'cname', ui.name(item)), cv, bar, a);
      let peaks = null;
      const paint = () => { if (peaks && cv.isConnected) drawWave(cv, peaks, a.duration ? a.currentTime / a.duration : 0, ui); };
      const noWave = () => { cv.remove(); seek.hidden = false; };   // no waveform: the position bar takes its place
      peaksOf(item, ui).then((p) => { if (!p) { noWave(); return; } peaks = p; requestAnimationFrame(paint); }).catch(noWave);
      const tick = () => { time.textContent = `${clock(a.currentTime)} / ${clock(a.duration)}`; if (a.duration) seek.value = String(Math.round(a.currentTime / a.duration * 1000)); };
      const face = () => { play.innerHTML = a.paused ? ICONS.play : ICONS.pause; play.title = a.paused ? 'Play' : 'Pause'; };
      const loud = () => { const off = a.muted || !a.volume; mute.innerHTML = off ? ICONS.muted : ICONS.volume; mute.title = off ? 'Sound on' : 'Mute'; level.value = String(a.muted ? 0 : Math.round(a.volume * 100)); };
      face(); loud();
      play.addEventListener('click', () => { if (a.paused) a.play().catch(() => {}); else a.pause(); });
      mute.addEventListener('click', () => { if (a.muted || !a.volume) { a.muted = false; if (!a.volume) a.volume = 1; } else a.muted = true; });
      level.addEventListener('input', () => { a.volume = Number(level.value) / 100; a.muted = false; });
      a.addEventListener('volumechange', loud);
      seek.addEventListener('input', () => { if (a.duration) a.currentTime = Number(seek.value) / 1000 * a.duration; });
      a.addEventListener('play', face); a.addEventListener('pause', face); a.addEventListener('loadedmetadata', tick);
      a.addEventListener('timeupdate', () => { paint(); tick(); }); a.addEventListener('seeked', () => { paint(); tick(); });
      cv.addEventListener('click', (e) => { if (!a.duration) return; const r = cv.getBoundingClientRect(); a.currentTime = a.duration * (e.clientX - r.left) / r.width; a.play().catch(() => {}); });
    }
  });
  // Fonts: a sample in the font itself, read from the file (nothing is installed in Windows).
  const fontFamilies = new Map();   // file -> the name it was loaded under
  async function familyOf(item, ui) {
    if (fontFamilies.has(item.file)) return fontFamilies.get(item.file);
    const fam = 'doughnut-font-' + (fontFamilies.size + 1), face = new FontFace(fam, await ui.bytes(item));
    await face.load(); document.fonts.add(face); fontFamilies.set(item.file, fam); return fam;
  }
  d.cards.add({
    id: 'font', name: 'Font', exts: ['ttf', 'otf', 'woff', 'woff2'], height: () => 190,
    render(item, box, ui) {
      const s = ui.el('div', 'fontsample');
      s.append(ui.el('div', 'fbig', 'The quick brown fox jumps over the lazy dog'), ui.el('div', 'fsmall', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &?!£'));
      box.append(ui.el('div', 'cname', ui.name(item)), s, ui.actions(item));
      familyOf(item, ui).then((fam) => { s.style.fontFamily = `"${fam}", sans-serif`; s.classList.add('on'); })
        .catch(() => s.replaceChildren(ui.el('div', 'filesub', 'This font could not be read here. Try its own program.')));
    }
  });
  // Blender files: the preview picture Blender saved inside the file (read by the app, no Blender needed; feature area)
  d.cards.add({
    id: 'blend', name: 'Blender file', exts: ['blend'], height: (w) => w * 0.75 + 80,
    render(item, box, ui) {
      const c = ui.el('div', 'pdfcard blendcard'), pic = ui.el('span', 'pdfpic'); pic.append(ui.el('span', 'fileico', 'BLEND'));
      c.append(pic, ui.el('span', 'cname', ui.name(item)), ui.el('span', 'filesub', 'Blender file'));
      box.append(c, ui.actions(item));
      ui.preview(item).then((url) => { if (!url) return; const img = ui.el('img'); img.alt = ''; img.src = url; pic.replaceChildren(img); pic.classList.add('on'); });
    }
  });
  d.cards.add({
    id: 'pdf', name: 'PDF', exts: ['pdf'], height: (w) => w * 0.75 + 50,
    // the top of the first page, once the app has taken its picture (the "PDF" label until then, or if it cannot)
    render(item, box, ui) {
      const b = ui.el('button', 'pdfcard'); b.title = 'Click to open the PDF';
      const pic = ui.el('span', 'pdfpic'); pic.append(ui.el('span', 'fileico', 'PDF'));
      b.append(pic, ui.el('span', 'cname', ui.name(item)), ui.el('span', 'filesub', 'Click to open'));
      b.addEventListener('click', () => ui.openPdf(item));
      box.append(b);
      ui.preview(item).then((url) => { if (!url) return; const img = ui.el('img'); img.alt = ''; img.src = url; pic.replaceChildren(img); pic.classList.add('on'); });
    }
  });
});
