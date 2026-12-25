// Writes the eight drum sounds of Beat pad as one WAV file, assets/pad-sounds.wav, and
// the licence note that goes with it. The sounds are made here from sine waves and
// noise (no recordings are used), so they belong to this repository: CC0 1.0.
//
//   node prepare.mjs <folder to write into>
//
// scripts/build-demos.mjs runs this before every build. The output is the same bytes
// every time: the noise comes from a fixed seed. Each sound fills one 400 ms slot,
// which is what main.dart's sprite table relies on.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2];
if (!out) throw new Error("usage: node prepare.mjs <folder>");
mkdirSync(out, { recursive: true });

const rate = 22050;
const slot = Math.round(rate * 0.4);
const tau = Math.PI * 2;

let seed = 20261220;
const noise = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x80000000 - 1;
};

// One-pole high-pass filter, to keep the noise bright.
function highPass(samples, cutoff) {
  const k = Math.exp((-tau * cutoff) / rate);
  let previousIn = 0;
  let previousOut = 0;
  return samples.map((x) => {
    previousOut = k * (previousOut + x - previousIn);
    previousIn = x;
    return previousOut;
  });
}

const make = (seconds, fn) => Array.from({ length: Math.round(rate * seconds) }, (_, i) => fn(i / rate, i));
const decay = (t, rateOfDecay) => Math.exp(-t * rateOfDecay);

// A sine whose pitch falls from `from` to `to` hertz.
function sweep(seconds, from, to, speed, level) {
  let phase = 0;
  return make(seconds, (t) => {
    phase += (tau * (to + (from - to) * decay(t, speed))) / rate;
    return Math.sin(phase) * decay(t, 7) * level;
  });
}

const mix = (...parts) => {
  const length = Math.max(...parts.map((p) => p.length));
  return Array.from({ length }, (_, i) => parts.reduce((sum, p) => sum + (p[i] ?? 0), 0));
};

const sounds = {
  kick: mix(sweep(0.4, 170, 45, 22, 1), make(0.01, (t) => noise() * (1 - t * 100) * 0.5)),
  snare: mix(
    highPass(make(0.25, (t) => noise() * decay(t, 16)), 900),
    sweep(0.2, 230, 170, 30, 0.5),
  ),
  hat: highPass(make(0.08, (t) => noise() * decay(t, 55)), 6000),
  "open hat": highPass(make(0.32, (t) => noise() * decay(t, 11) * 0.8), 6000),
  clap: highPass(
    make(0.3, (t) => noise() * (decay(t % 0.012, 120) * (t < 0.036 ? 1 : 0) + decay(t, 18) * 0.7)),
    1200,
  ),
  "low tom": sweep(0.4, 140, 75, 9, 0.9),
  "high tom": sweep(0.35, 230, 140, 10, 0.9),
  bell: make(0.4, (t) => (Math.sin(tau * 880 * t) + 0.6 * Math.sin(tau * 1320 * t) + 0.4 * Math.sin(tau * 2220 * t)) * decay(t, 6) * 0.35),
};

// 16-bit mono PCM, normalised to a common peak, each sound padded or cut to its slot with a short fade.
const names = Object.keys(sounds);
const pcm = Buffer.alloc(names.length * slot * 2);
names.forEach((name, index) => {
  const samples = sounds[name];
  const peak = Math.max(...samples.map(Math.abs)) || 1;
  for (let i = 0; i < slot; i++) {
    const fade = Math.min(1, (slot - i) / 400);
    const value = Math.max(-1, Math.min(1, ((samples[i] ?? 0) / peak) * 0.85 * fade));
    pcm.writeInt16LE(Math.round(value * 32767), (index * slot + i) * 2);
  }
});

const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(pcm.length, 40);
writeFileSync(join(out, "pad-sounds.wav"), Buffer.concat([header, pcm]));

writeFileSync(
  join(out, "SOUNDS.txt"),
  `pad-sounds.wav: the eight sounds of the Beat pad demo, one after another, 400 ms each, mono, 16 bit, ${rate} Hz.

Source: made for this site. demos/beat-pad/prepare.mjs draws each sound from sine waves and noise from a fixed
seed (${names.join(", ")}), so the file is the same on every build. No recording and no third-party sample is used.

Licence: CC0 1.0 Universal (public domain dedication), https://creativecommons.org/publicdomain/zero/1.0/.
You may copy, change and use the sounds for any purpose without asking.
`,
);
console.log(`pad-sounds.wav: ${names.length} sounds, ${(pcm.length / 1024).toFixed(0)} KB`);
