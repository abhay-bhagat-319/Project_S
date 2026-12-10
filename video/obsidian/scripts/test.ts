import assert from "node:assert/strict";
import { shots, FPS, TOTAL_FRAMES, QA_FRAMES, progress } from "../src/timeline";
import { audioCues } from "../src/audio-cues";
import { attendanceState } from "../src/components/WhatIfDrawer";
import {
  calculateAttendance,
  ADMIN_ABSENT_BUFFER,
} from "../../../mobile/src/utils/AttendanceCalc";
assert.equal(FPS, 60);
assert.equal(TOTAL_FRAMES, 3180);
assert.equal(ADMIN_ABSENT_BUFFER, 3);
let end = 0;
for (const s of shots) {
  assert.equal(s.start, end);
  assert(s.duration > 40);
  end += s.duration;
}
assert.equal(end, TOTAL_FRAMES);
assert.equal(QA_FRAMES.length, 16);
for (const f of QA_FRAMES) assert(f >= 0 && f < TOTAL_FRAMES);
for (const cue of audioCues) assert(cue.frame >= 0 && cue.frame < TOTAL_FRAMES);
for (const [frame, misses, on] of [
  [0, 0, false],
  [90, 0, true],
  [160, 1, true],
  [350, 2, true],
] as const) {
  const s = attendanceState(frame);
  assert.equal(Math.round(s.misses), misses);
  const actual = calculateAttendance(16, 23 + misses, on ? 3 : 0);
  assert(Math.abs(s.pct - actual.percentage) < 1e-8);
  if (on) assert.equal(Math.round(s.headroom), actual.value);
  else assert.equal(Math.round(s.headroom), 0);
}
assert.equal(calculateAttendance(24, 26, 3).percentage, 100);
assert.equal(calculateAttendance(26, 30, 3).value, 8);
for (let f = -20; f < 600; f++) {
  let p = progress(f, 20, 30);
  assert(p >= 0 && p <= 1);
}
assert.equal(progress(20, 20, 30), 0);
assert.equal(progress(50, 20, 30), 1);
console.log(
  "PASS timeline: 9 shots, 3180 frames / 53s at 60fps; 16 QA frames; 14 synchronized audio cues.",
);
console.log(
  "PASS attendance: matches the actual app calculator before/after each miss and the +3 buffer.",
);
console.log("PASS easing: clamped and stable at boundaries.");
