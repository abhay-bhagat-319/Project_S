/**
 * In-process stand-in for the Shiksha portal: one live session per student, HTML-encoded roll,
 * redirects to /login/ when the session is dead, and the per-host request limit of the native client.
 */
export function createFakePortal({
  courses = ['DSE312', 'DSE317', 'DSE325'],
  delays = {},
  maxPerHost = 8,
  sessionAlive = true,
} = {}) {
  const base = 'https://shiksha.iiserb.ac.in';
  const portal = { courses, log: [], logins: 0, failAttendance: new Set(), session: 'connect.sid=s0' };
  let active = 0;
  const waiting = [];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const delayFor = (path) => delays[path] ?? delays.default ?? 0;

  const user = '{&#34;name&#34;:&#34;Test&#34;,&#34;roll&#34;:24000,&#34;dept&#34;:&#34;DSE&#34;}';
  const pages = {
    '/secure/studentMyCourses': () =>
      `<body ng-controller="studentMyCourse" ng-init="init(('${user}'))"><table>${portal.courses
        .map((c) => `<tr><td>${c}</td><td>${c} title</td><td>Prof</td><td><a ng-click="getAttendanceData('${c},')"></a></td></tr>`)
        .join('')}</table></body>`,
    '/secure/studenthome': () =>
      `<body ng-init="initProfileInfo('{&#34;roll&#34;:24000,&#34;name&#34;:&#34;Test&#34;,&#34;profilePicture&#34;:&#34;${base}/students/profilepic/p.jpg&#34;}')"></body>`,
    '/secure/studentReports': () => `<div ng-init='initReports([])'></div>`,
    '/secure/studentClassTimeTable': () => `<div ng-init="init('[]')">My Time Table for 2026-2027-1 Semester</div>`,
  };

  const reply = (url, body, { status = 200, json = false, headers = {} } = {}) => ({
    status,
    ok: status >= 200 && status < 300,
    url: `${base}${url}`,
    headers: new Headers({ 'content-type': json ? 'application/json' : 'text/html', ...headers }),
    text: async () => (json ? JSON.stringify(body) : body),
    blob: async () => new Blob(['x']),
  });

  portal.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    const cookie = init.headers?.Cookie ?? portal.jar;
    const entry = { path, body: init.body, cookie };
    if (active >= maxPerHost) await new Promise((resolve) => waiting.push(resolve));
    active++;
    portal.log.push(entry);
    try {
      if (path === '/ldap_login_progress') {
        await sleep(delayFor(path));
        portal.logins++;
        portal.session = portal.jar = `connect.sid=s${portal.logins}`;
        return reply(path, '<input type="hidden" value="ok" id="status"/>', {
          headers: { 'set-cookie': `${portal.session}; Path=/; HttpOnly` },
        });
      }
      const authorized = cookie === portal.session;
      if (!authorized) {
        await sleep(delayFor('/login/'));
        return reply('/login/', '<form action="ldap_login_progress"></form>');
      }
      await sleep(delayFor(path));
      if (path === '/secure/studentMyCourseAttendance') {
        const course = JSON.parse(init.body).courseId.replace(',', '');
        if (portal.failAttendance.has(course)) return reply(path, 'down', { status: 503 });
        return reply(path, { status: 'ok', totalClasses: 20, presentClasses: 15, data: [] }, { json: true });
      }
      if (path === '/secure/courseMoreDetails') {
        const { courseId } = JSON.parse(init.body);
        return reply(path, { value: 1, moreDetails: { 'Course Title': courseId, Credits: '4' } }, { json: true });
      }
      return pages[path] ? reply(path, pages[path]()) : reply(path, 'missing', { status: 404 });
    } finally {
      active--;
      waiting.shift()?.();
    }
  };

  portal.jar = sessionAlive ? portal.session : 'connect.sid=stale';
  portal.count = (path) => portal.log.filter((entry) => entry.path === path).length;
  return portal;
}
