// Run: node --experimental-strip-types --no-warnings src/lib/clip.test.ts   (Node 22.6+)
import assert from "node:assert/strict";
import { clipProgress, clipStep, msUntilEnd, needSeekOnPlay, type Clip, type ClipState } from "../src/lib/clip.ts";

const ev = (position: number, paused = false, duration = 210) => ({ position, paused, duration });

// Simulates the player: the embed resumes where it last stopped, we feed its updates through clipStep and apply the actions.
function playSession(clip: Clip, resumeAt: number, durationSec = 210) {
  let pos = resumeAt, st: ClipState = { needSeek: needSeekOnPlay(clip, null) };
  const log: string[] = [];
  for (let tick = 0; tick < 200; tick++) {
    const step = clipStep(clip, st, ev(pos, false, durationSec));
    st = { needSeek: step.needSeek };
    if (step.action === "seek") { pos = clip.start; log.push(`seek@${tick}`); continue; }
    if (step.action === "stop") { log.push(`stop@${Math.round(pos)}`); return { log, pos, st }; }
    pos += 0.5;
  }
  return { log, pos, st };
}

// 1. The reported bug: 0:00-0:30, but the embed resumed at 0:30 (where the last clip ended) -> must jump back to 0:00 and play 30 s
for (const [start, end, resume] of [[0, 30, 30], [0, 30, 95], [45, 75, 0], [45, 75, 75], [90, 150, 12], [90, 150, 150], [0, 30, 0], [45, 75, 45]] as const) {
  const r = playSession({ start, end }, resume);
  const needsJump = !(resume >= start - 1.5 && resume <= start + 4);
  assert.equal(r.log.filter((x) => x.startsWith("seek")).length, needsJump ? 1 : 0, `${start}-${end} resume ${resume}: ${r.log}`);
  assert.ok(r.log.at(-1)?.startsWith("stop@"), `${start}-${end} must stop`);
  assert.ok(Math.abs(r.pos - end) <= 1, `stops at the end (${r.pos} vs ${end})`);
}

// 2. After the clip stops, the next Play seeks to the start again (the old code left the player at the end)
let st: ClipState = { needSeek: false };
let s = clipStep({ start: 45, end: 75 }, st, ev(75.2)); assert.equal(s.action, "stop"); assert.equal(s.needSeek, true);
assert.equal(needSeekOnPlay({ start: 45, end: 75 }, 75.2), true);
s = clipStep({ start: 45, end: 75 }, { needSeek: true }, ev(75.2)); assert.equal(s.action, "seek");

// 3. Pause in the middle and Play again resumes there; pausing at the very end restarts
assert.equal(needSeekOnPlay({ start: 45, end: 75 }, 60), false);
assert.equal(needSeekOnPlay({ start: 45, end: 75 }, 74.5), true);
assert.equal(needSeekOnPlay({ start: 45, end: 75 }, 3), true);
assert.equal(needSeekOnPlay({ start: 45, end: 75 }, null), true);

// 4. Paused updates never trigger anything and keep the flag
assert.deepEqual(clipStep({ start: 45, end: 75 }, { needSeek: true }, ev(0, true)), { action: "none", needSeek: true, preview: false });

// 5. Logged-out Spotify plays a 30 s preview: a start beyond it can't be reached, so don't seek forever; the preview is flagged
s = clipStep({ start: 90, end: 150 }, { needSeek: true }, ev(2, false, 30)); assert.equal(s.action, "none"); assert.equal(s.preview, true); assert.equal(s.needSeek, false);
s = clipStep({ start: 0, end: 30 }, { needSeek: true }, ev(12, false, 30)); assert.equal(s.action, "seek"); assert.equal(s.preview, true); // inside the preview: seeking still works
assert.equal(clipStep({ start: 0, end: 30 }, { needSeek: false }, ev(10, false, 210)).preview, false);

// 6. Timer and progress helpers
assert.equal(msUntilEnd({ start: 0, end: 30 }, 10), 20000); assert.equal(msUntilEnd({ start: 0, end: 30 }, 31), 0);
assert.equal(clipProgress({ start: 45, end: 75 }, 60), 0.5); assert.equal(clipProgress({ start: 45, end: 75 }, 10), 0); assert.equal(clipProgress({ start: 45, end: 75 }, 99), 1);
console.log("CLIP OK");
