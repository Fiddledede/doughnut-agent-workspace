// The test kit's stand-in for sherpa-onnx-offline.exe (Voice, feature area): for each .wav file it is given it prints one
// line of JSON, as the real program does, saying how long the recording was; and it writes its command line down.
'use strict';
const fs = require('fs');
const args = process.argv.slice(2);
if (process.env.DOUGHNUT_VOICE_TEST_LOG) fs.appendFileSync(process.env.DOUGHNUT_VOICE_TEST_LOG, JSON.stringify(args) + '\n');
for (const a of args) {
  if (!a.toLowerCase().endsWith('.wav')) continue;
  const secs = Math.max(0, fs.statSync(a).size - 44) / 32000;
  process.stdout.write(JSON.stringify({ lang: '', emotion: '', event: '', text: `stand-in heard ${secs.toFixed(1)} seconds` }) + '\n');
}
