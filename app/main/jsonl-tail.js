// Reading a growing JSONL file (one JSON object per line) a piece at a time: each look reads only what was added since the
// last one. Agents' conversation records only ever grow, so the usage and conversation readers share this. Plain Node.
'use strict';
const fs = require('fs');

// c: the caller's own note for this file, with c.at = bytes read so far (0 at first). Calls each(line) for every whole new
// line; a last line still being written stays unread until its line end arrives. Answers the file's size, or -1 if it is gone.
// A file that became shorter (replaced) is the caller's to notice: compare the size with c.at before calling.
function readNew(file, c, each) {
  let size; try { size = fs.statSync(file).size; } catch { return -1; }
  if (size <= c.at) return size;
  const fd = fs.openSync(file, 'r');
  try {
    let rest = Buffer.alloc(0);
    while (c.at + rest.length < size) {
      const b = Buffer.alloc(Math.min(4 << 20, size - c.at - rest.length));
      const n = fs.readSync(fd, b, 0, b.length, c.at + rest.length); if (!n) break;
      const all = Buffer.concat([rest, b.subarray(0, n)]), end = all.lastIndexOf(10);
      if (end < 0) { rest = all; continue; }
      for (const line of all.subarray(0, end).toString('utf8').split('\n')) each(line);
      c.at += end + 1; rest = all.subarray(end + 1);
    }
  } finally { fs.closeSync(fd); }
  return size;
}

module.exports = { readNew };
