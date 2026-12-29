import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const svgSource = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'components', 'TimetableExportSvg.tsx'),
  'utf8'
);

test('TimetableExportSvg uses taller card dimensions for stacked 3-row layout', () => {
  assert.match(svgSource, /const H_SINGLE_LANE_H = 102;/);
  assert.match(svgSource, /const H_MULTI_LANE_H = 92;/);
  assert.match(svgSource, /const V_HOUR_H = 132;/);
});

test('TimetableExportSvg removes 72px room badge cap and places room pill on bottom row with bold width margin', () => {
  assert.doesNotMatch(svgSource, /Math\.min\(72,/);
  assert.match(svgSource, /Math\.min\(innerW, Math\.max\(30, Math\.ceil\(roomTextMeasured \+ ROOM_PILL_PAD_X \* 2 \+ 4\)\)\)/);
  assert.match(svgSource, /const roomPillY = y \+ h - padBottom - roomPillH;/);
  assert.match(svgSource, /const BOLD_WIDTH_FACTOR = 1\.08;/);
  assert.match(svgSource, /bold \? BOLD_WIDTH_FACTOR : 1/);
  assert.match(svgSource, /showBottomRoom &&/);
});

test('TimetableExportSvg guards row vertical bounds against overlap and overflow', () => {
  assert.match(svgSource, /const showBottomRoom = Boolean\(room\) && roomPillY >= minRoomPillTop;/);
  assert.match(svgSource, /const line1Fits = titleTopBaselineY \+ titleDescender <= titleBottomLimit;/);
  assert.match(svgSource, /const line2Fits = titleTopBaselineY \+ lineStep \+ titleDescender <= titleBottomLimit;/);
  assert.match(svgSource, /const innerW = Math\.max\(0, w - padX \* 2\);/);
});

test('TimetableExportSvg renders Course Code -> Title -> Room Pill in vertical order', () => {
  const codeIdx = svgSource.indexOf('{codeText}');
  const titleIdx = svgSource.indexOf('{titleLines.map');
  const roomIdx = svgSource.indexOf('{showBottomRoom && (');
  assert.ok(codeIdx > 0 && titleIdx > codeIdx && roomIdx > titleIdx);
});
