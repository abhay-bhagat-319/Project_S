import assert from 'node:assert/strict';
import { register } from 'node:module';
import test, { beforeEach } from 'node:test';

register(new URL('./helpers/rn-mock-loader.mjs', import.meta.url));
console.log = () => {};
console.warn = () => {};

const { AcademicDocsService } = await import(
  new URL('../src/services/AcademicDocsService.ts', import.meta.url).href
);

const reply = (status, headers = {}, body = '') => ({
  status,
  ok: status >= 200 && status < 300,
  headers: new Headers(headers),
  text: async () => body,
});
const offline = async () => {
  throw new TypeError('Network request failed');
};

beforeEach(() => {
  globalThis.__MOCK_ASYNC_STORAGE__?.clear();
});

test('an offline refresh reports every document as failed and keeps the last real check', async () => {
  globalThis.fetch = async () => reply(200, { etag: 'v1' });
  const online = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(online.failedCount, 0);

  globalThis.fetch = offline;
  const result = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(result.failedCount, result.docs.length);
  assert.equal(result.updatedCount, 0);
  assert.deepEqual(
    result.docs.map((d) => [d.etag, d.lastCheckedAt]),
    online.docs.map((d) => [d.etag, d.lastCheckedAt])
  );
});

test('a never-checked document has no check time after an offline refresh', async () => {
  globalThis.fetch = offline;
  const { docs } = await AcademicDocsService.revalidateAllSchedules();
  assert.ok(docs.every((d) => d.lastCheckedAt === undefined));
});

test('server errors count as failed and 304 counts as checked', async () => {
  let headCalls = 0;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'HEAD') return reply(200, {}, '<html></html>');
    return reply(headCalls++ === 0 ? 503 : 304);
  };
  const { failedCount } = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(failedCount, 1);
});

test('revalidateAllSchedules auto-detects a revised DOAA interactive HTML timetable URL', async () => {
  const scheduleHtml = `
    <div id="collapseTwo">
      <table><tbody>
        <!-- <tr><td>Old Sem</td><td><a href="https://www.iiserb.ac.in/class_timetable_old.html">HTML</a></td></tr> -->
        <tr>
          <td>Class Time Table 2026-27 II Semester (Rev 2)</td>
          <td><a href="https://www.iiserb.ac.in/class_timetable_2026_2027_II_15_JAN.html">Open</a></td>
        </tr>
      </tbody></table>
    </div>
    <div id="headingThree"></div>
  `;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/doaa/schedule') && init?.method === 'GET') {
      return reply(200, {}, scheduleHtml);
    }
    return reply(200, { etag: 'v1' });
  };
  const { docs, failedCount } = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(failedCount, 0);
  const tt = docs.find((d) => d.id === 'class_timetable');
  assert.ok(tt);
  assert.equal(tt.url, 'https://www.iiserb.ac.in/class_timetable_2026_2027_II_15_JAN.html');
  assert.equal(tt.title, 'Class Time Table 2026-27 II Semester (Rev 2)');
  assert.equal(tt.fileName, 'class_timetable_2026_2027_II_15_JAN.html');
});
