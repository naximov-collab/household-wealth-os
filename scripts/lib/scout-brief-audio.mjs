/**
 * Short square-wave loop for the Scout brief console.
 * Plays only while the process is attached to a console.
 */

import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const RATE = 22050;

function square(freq, seconds, amp, offset) {
  const n = Math.floor(RATE * seconds);
  const out = new Float32Array(n);
  const period = RATE / freq;
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 80) * Math.min(1, (n - i) / 200);
    const phase = ((i + offset) % period) / period;
    const hat = i < 180 ? (Math.random() * 2 - 1) * 0.08 * (1 - i / 180) : 0;
    out[i] = ((phase < 0.5 ? amp : -amp) * env + hat);
  }
  return out;
}

/** A-minor riff, about four seconds, meant to loop. */
export function buildLoopWav() {
  const eighth = 60 / 148 / 2;
  const notes = [
    [220, 1], [261.63, 1], [329.63, 1], [440, 2],
    [392, 1], [329.63, 1], [293.66, 1], [329.63, 2],
    [220, 1], [329.63, 1], [392, 1], [493.88, 1],
    [440, 1], [349.23, 1], [293.66, 1], [220, 2],
  ];
  const chunks = [];
  let at = 0;
  for (const [freq, beats] of notes) {
    chunks.push(square(freq, eighth * beats, 0.16, at));
    at += 40;
  }
  const samples = chunks.reduce((n, c) => n + c.length, 0);
  const data = Buffer.alloc(samples * 2);
  let o = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      data.writeInt16LE((s * 32767) | 0, o);
      o += 2;
    }
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export function writeLoopWav(path) {
  writeFileSync(path, buildLoopWav());
}

/** Start a hidden PowerShell loop. Returns a stop function. */
export function startBitLoop(wavPath) {
  const safe = wavPath.replaceAll("'", "''");
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      `$p = New-Object System.Media.SoundPlayer '${safe}'; $p.PlayLooping(); while ($true) { Start-Sleep -Seconds 4 }`,
    ],
    { stdio: "ignore", windowsHide: true },
  );
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      child.kill();
    } catch {
      /* already gone */
    }
  };
}
