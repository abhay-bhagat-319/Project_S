import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

register(new URL('./helpers/rn-mock-loader.mjs', import.meta.url));
globalThis.__DEV__ = false;

const {
  cyrb53,
  decodeStudentTimetableFromDoaaHtml,
  extractLatestClassTimetableUrlFromScheduleHtml,
  isTrustedIiserbHtmlUrl,
  isValidDoaaTimetableHtml,
  mergeRoomSlotBlocks,
  parseCourseCatalogFromDoaaHtml,
  parseRoomAvailabilityFromDoaaHtml,
  parseSemesterFromDoaaHtml,
  splitCourseCodeAndBatch,
} = await import(new URL('../src/utils/doaaTimetableParser.ts', import.meta.url).href);

function sealRollEntry(salt, roll, plaintext) {
  const key = cyrb53(`${salt}|id|${roll}`, 7).toString(36);
  let hex = '';
  for (let i = 0; i < plaintext.length; i += 1) {
    const byte = plaintext.charCodeAt(i) ^ (cyrb53(`${salt}|k${i}|${roll}`, 11) & 255);
    hex += byte.toString(16).padStart(2, '0');
  }
  return { key, hex };
}

function buildSyntheticDoaaHtml(roll = '99001') {
  const salt = 'testsalt12345678';
  const { key, hex } = sealRollEntry(salt, roll, '0,1');
  const mineWeek = {
    0: { c: 'BIO102X', w: [['MON', 11], ['THU', 11]], r: 'LHC-L5' },
    1: { c: 'BIO206 [Batch 1]', w: [['TUE', 14], ['TUE', 15], ['TUE', 16], ['TUE', 17]], r: 'AB3-201-Bio Lab' },
  };
  const mineData = { salt, s: { [key]: hex } };

  return `<!doctype html>
<html>
<head><title>Class Timetable 2026-2027-II</title></head>
<body>
<main>
  <h1>Class Timetable 2026-2027-II</h1>
  <div class="view" data-view="free">
    <div class="free-day" data-day="MON">
      <table>
        <tbody>
          <tr data-b="LHC" data-t="lecture" data-s="304">
            <th scope="row">LHC-L1</th>
            <td class="seats">304</td>
            <td class="free" data-h="8"></td>
            <td class="busy" data-h="10">EES208</td>
          </tr>
          <tr data-b="AB3" data-t="lecture" data-s="100">
            <th scope="row">AB3-101</th>
            <td class="seats">100</td>
            <td class="busy" data-h="8">PHY102</td>
            <td class="free" data-h="10"></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <div class="view" data-view="list">
    <details class="filter" data-key="dept" data-all="All departments">
      <div class="panel">
        <label><input type="checkbox" value="1"> BIO: Biological Sciences</label>
        <label><input type="checkbox" value="2"> CHM: Chemistry</label>
      </div>
    </details>
    <details class="filter" data-key="level" data-all="All levels">
      <div class="panel">
        <label><input type="checkbox" value="100"> 100 level</label>
        <label><input type="checkbox" value="200"> 200 level</label>
      </div>
    </details>
    <tbody data-rows="1">
      <tr data-dept="1" data-cohorts="BSMS-1st year" data-c="0" data-levels="100" data-by="Prof. Test">
        <td><strong>BIO102X</strong></td>
        <td>Biology II: Fundamentals of Cell Biology</td>
        <td>Slot E (MON 11:00, THU 11:00)</td>
        <td>LHC-L5</td>
        <td>Prof. Test</td>
      </tr>
      <tr data-dept="1" data-cohorts="BSMS-2nd year" data-c="1" data-levels="200" data-kind="lab" data-by="Prof. Lab">
        <td><strong>BIO206 [Batch 1]</strong></td>
        <td>Biology Lab II</td>
        <td>TUE 14:00-17:55</td>
        <td>AB3-201-Bio Lab</td>
        <td>Prof. Lab</td>
      </tr>
    </tbody>
  </div>
  <div class="view" data-view="mine">
    <tbody data-rows="1">
      <tr data-c="0">
        <td><strong>BIO102X</strong></td>
        <td>Biology II: Fundamentals of Cell Biology</td>
        <td>Slot E (MON 11:00, THU 11:00)</td>
        <td>LHC-L5</td>
        <td>Prof. Test</td>
      </tr>
      <tr data-c="1">
        <td><strong>BIO206 [Batch 1]</strong></td>
        <td>Biology Lab II</td>
        <td>TUE 14:00-17:55</td>
        <td>AB3-201-Bio Lab</td>
        <td>Prof. Lab</td>
      </tr>
    </tbody>
  </div>
</main>
<script id="mine-week-data" type="application/json">${JSON.stringify(mineWeek)}</script>
<script id="mine-data" type="application/json">${JSON.stringify(mineData)}</script>
</body>
</html>`;
}

test('splitCourseCodeAndBatch extracts batch label cleanly', () => {
  assert.deepEqual(splitCourseCodeAndBatch('BIO206 [Batch 1]'), {
    courseCode: 'BIO206',
    batchLabel: 'Batch 1',
  });
  assert.deepEqual(splitCourseCodeAndBatch('CHM 204'), {
    courseCode: 'CHM204',
  });
});

test('decodeStudentTimetableFromDoaaHtml unseals student classes, merges lab blocks, and handles missing roll', () => {
  const html = buildSyntheticDoaaHtml('99001');
  assert.equal(isValidDoaaTimetableHtml(html), true);
  assert.equal(parseSemesterFromDoaaHtml(html), '2026-2027-II');

  const decoded = decodeStudentTimetableFromDoaaHtml(html, ' 99001 ');
  assert.ok(decoded);
  assert.equal(decoded.semester, '2026-2027-II');
  assert.equal(decoded.entries.length, 3);

  const monBio = decoded.entries.find((e) => e.dayIndex === 0 && e.courseCode === 'BIO102X');
  assert.ok(monBio);
  assert.equal(monBio.startMinutes, 11 * 60);
  assert.equal(monBio.endMinutes, 11 * 60 + 55);
  assert.equal(monBio.room, 'LHC-L5');
  assert.equal(monBio.courseTitle, 'Biology II: Fundamentals of Cell Biology');
  assert.equal(monBio.slotName, 'Slot E');

  const tueLab = decoded.entries.find((e) => e.dayIndex === 1 && e.courseCode === 'BIO206');
  assert.ok(tueLab);
  assert.equal(tueLab.startMinutes, 14 * 60);
  assert.equal(tueLab.endMinutes, 17 * 60 + 55);
  assert.equal(tueLab.slotName, 'Batch 1');
  assert.equal(tueLab.room, 'AB3-201-Bio Lab');

  assert.equal(decodeStudentTimetableFromDoaaHtml(html, '00000'), null);
});

test('parseRoomAvailabilityFromDoaaHtml parses buildings, seats, and free/busy slots accurately', () => {
  const html = buildSyntheticDoaaHtml('99001');
  const rooms = parseRoomAvailabilityFromDoaaHtml(html, 'https://example.test/tt.html');
  assert.ok(rooms);
  assert.equal(rooms.semester, '2026-2027-II');
  assert.deepEqual(rooms.buildings, ['AB3', 'LHC']);
  assert.deepEqual(rooms.hours, [8, 10]);
  assert.equal(rooms.days.MON.length, 2);
  assert.deepEqual(rooms.days.MON[0], {
    room: 'LHC-L1',
    building: 'LHC',
    seats: 304,
    roomType: 'lecture',
    slots: {
      8: { busy: false },
      10: { busy: true, course: 'EES208' },
    },
  });
});

test('real saved DOAA timetable HTML parses cleanly when present (structural sanity only)', () => {
  const realPath = path.resolve(
    __dirname,
    '../../docs/portal_pages/class_timetable_2026_2027_II_28_DEC.html'
  );
  if (!fs.existsSync(realPath)) return;

  const html = fs.readFileSync(realPath, 'utf8');
  assert.equal(isValidDoaaTimetableHtml(html), true);
  assert.equal(parseSemesterFromDoaaHtml(html), '2026-2027-II');

  const rooms = parseRoomAvailabilityFromDoaaHtml(html);
  assert.ok(rooms);
  assert.deepEqual(rooms.hours, [8, 9, 10, 11, 12, 14, 15, 16, 17, 18]);
  assert.equal(rooms.days.MON.length, 23);
  assert.equal(rooms.days.FRI.length, 23);
  assert.ok(rooms.buildings.includes('LHC'));

  const catalog = parseCourseCatalogFromDoaaHtml(html);
  assert.ok(catalog);
  assert.equal(catalog.departments.length, 10);
  assert.equal(catalog.levels.length, 6);
  assert.equal(catalog.courses.length, 192);
  assert.ok(catalog.cohorts.includes('BSMS-1st year'));
  assert.ok(catalog.courses.some((c) => c.kind === 'lab'));
});

test('parseCourseCatalogFromDoaaHtml extracts dept, level, kind, cohort, and days filters', () => {
  const html = buildSyntheticDoaaHtml('99001');
  const catalog = parseCourseCatalogFromDoaaHtml(html);
  assert.ok(catalog);
  assert.deepEqual(
    catalog.departments.map((d) => d.shortLabel),
    ['BIO', 'CHM']
  );
  assert.deepEqual(
    catalog.levels.map((l) => l.shortLabel),
    ['100', '200']
  );
  assert.deepEqual(catalog.cohorts, ['BSMS-1st year', 'BSMS-2nd year']);
  assert.equal(catalog.courses.length, 2);
  assert.equal(catalog.courses[0].kind, 'lecture');
  assert.deepEqual(catalog.courses[0].days, ['MON', 'THU']);
  assert.equal(catalog.courses[1].kind, 'lab');
  assert.equal(catalog.courses[1].batchLabel, 'Batch 1');
  assert.deepEqual(catalog.courses[1].days, ['TUE']);
});

test('extractLatestClassTimetableUrlFromScheduleHtml ignores comments, PDFs, and untrusted hosts', () => {
  assert.equal(isTrustedIiserbHtmlUrl('https://www.iiserb.ac.in/class_timetable_2026_2027_II_10_JAN.html'), true);
  assert.equal(isTrustedIiserbHtmlUrl('https://evil.example.com/class_timetable.html'), false);
  assert.equal(isTrustedIiserbHtmlUrl('https://www.iiserb.ac.in/class_time_table.pdf'), false);

  const scheduleHtml = `
    <div id="collapseTwo">
      <table><tbody>
        <!-- <tr><td>Commented Out</td><td><a href="https://www.iiserb.ac.in/class_timetable_old.html">HTML</a></td></tr> -->
        <tr><td>Legacy PDF</td><td><a href="https://acad.iiserb.ac.in/pdf_docs/schedule/class_time_table.pdf">PDF</a></td></tr>
        <tr><td>External Link</td><td><a href="https://evil.example.com/class_timetable_bad.html">Bad</a></td></tr>
        <tr><td>Class Time Table 2026-27 II Semester (Revised)</td><td><a href="/class_timetable_2026_2027_II_12_JAN.html">Open</a></td></tr>
      </tbody></table>
    </div>
    <div id="collapseThree">
      <tr><td>Other</td><td><a href="/holidays_timetable.html">No</a></td></tr>
    </div>
  `;

  const result = extractLatestClassTimetableUrlFromScheduleHtml(scheduleHtml);
  assert.deepEqual(result, {
    url: 'https://www.iiserb.ac.in/class_timetable_2026_2027_II_12_JAN.html',
    title: 'Class Time Table 2026-27 II Semester (Revised)',
  });

  // PDF-only schedule page returns null so fallback URL is preserved
  const pdfOnly = '<div id="collapseTwo"><table><tr><td>Class Time Table</td><td><a href="https://acad.iiserb.ac.in/pdf/class_time_table.pdf">PDF</a></td></tr></table></div><div id="headingThree"></div>';
  assert.equal(extractLatestClassTimetableUrlFromScheduleHtml(pdfOnly), null);
});

test('mergeRoomSlotBlocks merges contiguous same-type hours and stops at lunch gaps', () => {
  const blocks = mergeRoomSlotBlocks(
    [8, 9, 10, 11, 12, 14, 15, 16, 17, 18],
    {
      8: { busy: false },
      9: { busy: false },
      10: { busy: true, course: 'CHM202' },
      11: { busy: true, course: 'CHM202' },
      12: { busy: false },
      14: { busy: false },
      15: { busy: true, course: 'PHY101' },
      16: { busy: true, course: 'BIO102' },
      17: { busy: false },
      18: { busy: false },
    }
  );

  assert.deepEqual(
    blocks.map((b) => [b.startHour, b.endHour, b.busy, b.course ?? null]),
    [
      [8, 10, false, null],
      [10, 12, true, 'CHM202'],
      [12, 13, false, null],
      [14, 15, false, null],
      [15, 17, true, 'PHY101, BIO102'],
      [17, 19, false, null],
    ]
  );
});
