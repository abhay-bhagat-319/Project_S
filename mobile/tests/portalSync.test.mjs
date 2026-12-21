import assert from 'node:assert/strict';
import { register } from 'node:module';
import test, { beforeEach } from 'node:test';
import { createFakePortal } from './helpers/fake-portal.mjs';

register(new URL('./helpers/rn-mock-loader.mjs', import.meta.url));
globalThis.__DEV__ = false;
console.log = () => {};
console.warn = () => {};

const { HttpPortalClient } = await import(
  new URL('../src/services/HttpPortalClient.ts', import.meta.url).href
);
const { CacheService } = await import(new URL('../src/services/CacheService.ts', import.meta.url).href);

const ATTENDANCE = '/secure/studentMyCourseAttendance';
const COURSES = '/secure/studentMyCourses';
const cachedItem = (courseCode, present = 9) => ({
  courseCode,
  courseTitle: courseCode,
  instructor: 'Prof',
  attendanceArg: `${courseCode},`,
  present,
  absent: 10 - present,
  totalClasses: 10,
  percentage: present * 10,
  records: [],
});

function usePortal(options) {
  const portal = createFakePortal(options);
  globalThis.fetch = portal.fetch;
  return portal;
}

beforeEach(() => {
  globalThis.__MOCK_ASYNC_STORAGE__?.clear();
  globalThis.__MOCK_SECURE_STORE__?.clear();
  globalThis.__MOCK_SECURE_STORE__?.set('shiksha_username', 'student');
  globalThis.__MOCK_SECURE_STORE__?.set('shiksha_password', 'secret');
  HttpPortalClient.clearSession();
});

test('first sync reads the HTML-encoded roll from My Courses without needing the profile', async () => {
  const portal = usePortal();
  const data = await HttpPortalClient.syncAttendance();
  assert.equal(data.items.length, 3);
  assert.equal(data.items[0].percentage, 75);
  assert.equal(portal.count('/secure/studenthome'), 0);
  for (const entry of portal.log.filter((e) => e.path === ATTENDANCE)) {
    assert.equal(JSON.parse(entry.body).roll, '24000');
  }
});

test('known courses are requested in parallel with My Courses, which stays authoritative', async () => {
  const portal = usePortal({ courses: ['DSE312', 'NEW101'], delays: { [COURSES]: 60 } });
  await CacheService.cacheProfileData({ roll: '24000' });
  await CacheService.cacheAttendanceData({ items: [cachedItem('DSE312'), cachedItem('OLD999')], timestamp: '' });

  const pending = HttpPortalClient.syncAttendance();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(portal.count(ATTENDANCE), 2, 'attendance starts before My Courses has answered');

  const data = await pending;
  assert.deepEqual(data.items.map((i) => i.courseCode), ['DSE312', 'NEW101']);
  assert.equal(portal.count(ATTENDANCE), 3, 'no course is fetched twice');
});

test('early results for a different roll number are discarded', async () => {
  const portal = usePortal({ courses: ['DSE312'] });
  await CacheService.cacheProfileData({ roll: '99999' });
  await CacheService.cacheAttendanceData({ items: [cachedItem('DSE312')], timestamp: '' });
  await HttpPortalClient.syncAttendance();
  const rolls = portal.log.filter((e) => e.path === ATTENDANCE).map((e) => JSON.parse(e.body).roll);
  assert.deepEqual(rolls, ['99999', '24000']);
});

test('an expired session causes exactly one login, even when expired replies arrive late', async () => {
  const portal = usePortal({ sessionAlive: false, delays: { '/ldap_login_progress': 5 } });
  const original = portal.fetch;
  let first = true;
  globalThis.fetch = async (url, init) => {
    const response = await original(url, init);
    if (response.url.endsWith('/login/') && !first) await new Promise((r) => setTimeout(r, 60));
    first = false;
    return response;
  };
  await CacheService.cacheProfileData({ roll: '24000' });
  await CacheService.cacheAttendanceData({
    items: ['DSE312', 'DSE317', 'DSE325'].map((c) => cachedItem(c)),
    timestamp: '',
  });
  const data = await HttpPortalClient.syncAttendance();
  assert.equal(portal.logins, 1);
  assert.deepEqual(data.items.map((i) => i.present), [15, 15, 15]);
  assert.equal(portal.count('/secure/studenthome'), 0, 'recovery skips the confirmation page');
});

test('a failed course keeps its cached numbers; total failure leaves the cache untouched', async () => {
  const portal = usePortal();
  await CacheService.cacheAttendanceData({ items: [cachedItem('DSE317', 9)], timestamp: 'old' });
  portal.failAttendance.add('DSE317');
  const data = await HttpPortalClient.syncAttendance();
  assert.deepEqual(data.items.map((i) => i.present), [15, 9, 15]);

  const before = JSON.stringify(await CacheService.getCachedAttendanceData());
  portal.courses.forEach((c) => portal.failAttendance.add(c));
  await assert.rejects(HttpPortalClient.syncAttendance());
  assert.equal(JSON.stringify(await CacheService.getCachedAttendanceData()), before);
});

test('syncAll publishes attendance before slower sections and requests it before course details', async () => {
  const portal = usePortal({
    courses: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'],
    delays: { default: 5, '/secure/studenthome': 120, '/secure/studentReports': 120 },
  });
  const order = [];
  await HttpPortalClient.syncAll({
    forceRefreshDetails: true,
    handlers: {
      onAttendance: () => order.push('attendance'),
      onProfile: () => order.push('profile'),
      onCourses: () => order.push('courses'),
      onTimetable: () => order.push('timetable'),
    },
  });
  assert.ok(order.indexOf('attendance') < order.indexOf('profile'));
  assert.deepEqual([...order].sort(), ['attendance', 'courses', 'profile', 'timetable']);
  assert.ok((await CacheService.getLastSyncTime()) > 0);
  const paths = portal.log.map((e) => e.path);
  assert.ok(paths.lastIndexOf(ATTENDANCE) < paths.lastIndexOf('/secure/courseMoreDetails'));
});

test('a refresh during a running attendance sync joins it', async () => {
  const portal = usePortal({ delays: { default: 10 } });
  const [a, b] = await Promise.all([HttpPortalClient.syncAttendance(), HttpPortalClient.syncAttendance()]);
  assert.equal(a, b);
  assert.equal(portal.count(COURSES), 1);
});

test('logging out during a sync writes nothing back and publishes nothing', async () => {
  usePortal({ delays: { default: 25 } });
  const published = [];
  const pending = HttpPortalClient.syncAll({
    handlers: { onAttendance: () => published.push('attendance'), onProfile: () => published.push('profile') },
  });
  await new Promise((resolve) => setTimeout(resolve, 35));
  HttpPortalClient.cancelActiveSyncs();
  globalThis.__MOCK_ASYNC_STORAGE__.clear();
  await assert.rejects(pending);
  assert.deepEqual(published, []);
  assert.equal(globalThis.__MOCK_ASYNC_STORAGE__.size, 0);
});
