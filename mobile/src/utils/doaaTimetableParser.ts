import { HtmlParser } from './htmlParser';

export const DOAA_SCHEDULE_PAGE_URL = 'https://www.iiserb.ac.in/doaa/schedule';
export const DOAA_CLASS_TIMETABLE_URL =
  'https://www.iiserb.ac.in/class_timetable_2026_2027_II_28_DEC.html';

/**
 * Validates that a candidate URL points to an HTML page hosted on iiserb.ac.in.
 */
export function isTrustedIiserbHtmlUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'iiserb.ac.in' && !host.endsWith('.iiserb.ac.in')) return false;
    return /\.html?$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Parses DOAA's schedule page HTML to find the latest active interactive class timetable URL.
 * Ignores HTML comments (where DOAA archives old semesters), scopes to #collapseTwo when present,
 * and rejects PDFs or non-iiserb.ac.in hosts.
 */
export function extractLatestClassTimetableUrlFromScheduleHtml(
  scheduleHtml: string,
  baseUrl = DOAA_SCHEDULE_PAGE_URL
): { url: string; title?: string } | null {
  if (!scheduleHtml) return null;
  const uncommented = scheduleHtml.replace(/<!--[\s\S]*?-->/g, '');

  const collapseIdx = uncommented.search(/id=["']collapseTwo["']/i);
  let region = uncommented;
  if (collapseIdx !== -1) {
    const afterStart = uncommented.slice(collapseIdx);
    const nextSectionIdx = afterStart.search(/id=["'](?:headingThree|collapseThree)["']/i);
    region = nextSectionIdx !== -1 ? afterStart.slice(0, nextSectionIdx) : afterStart;
  }

  const resolveCandidate = (href: string): string | null => {
    const trimmed = href.trim();
    if (!trimmed) return null;
    try {
      const resolved = new URL(trimmed, baseUrl).toString();
      return isTrustedIiserbHtmlUrl(resolved) ? resolved : null;
    } catch {
      return null;
    }
  };

  const candidates: Array<{ url: string; title?: string; priority: number }> = [];

  // Prefer rows inside tables so we can grab the official human-readable title
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(region)) !== null) {
    const rowHtml = rowMatch[1];
    const linkMatch = rowHtml.match(/<a[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const url = resolveCandidate(linkMatch[1]);
    if (!url) continue;
    const pathLower = url.toLowerCase();
    const textLower = HtmlParser.stripHtml(rowHtml).toLowerCase();
    if (!pathLower.includes('timetable') && !pathLower.includes('time_table') && !textLower.includes('time table') && !textLower.includes('timetable')) {
      continue;
    }
    const firstTd = rowHtml.match(/<td[^>]*>([\s\S]*?)<\/td>/i);
    const title = firstTd ? HtmlParser.stripHtml(firstTd[1]).replace(/\s+/g, ' ').trim() : undefined;
    const priority = pathLower.includes('class_timetable') ? 2 : 1;
    candidates.push({ url, title: title || undefined, priority });
  }

  if (candidates.length === 0) {
    const linkRegex = /<a[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRegex.exec(region)) !== null) {
      const url = resolveCandidate(linkMatch[1]);
      if (!url) continue;
      const pathLower = url.toLowerCase();
      if (!pathLower.includes('timetable') && !pathLower.includes('time_table')) continue;
      const label = HtmlParser.stripHtml(linkMatch[2]).replace(/\s+/g, ' ').trim();
      const priority = pathLower.includes('class_timetable') ? 2 : 1;
      candidates.push({ url, title: label || undefined, priority });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.priority - a.priority);
  return { url: candidates[0].url, title: candidates[0].title };
}

export const DOAA_DAY_CODES = ['MON', 'TUE', 'WED', 'THU', 'FRI'] as const;
export type DoaaDayCode = (typeof DOAA_DAY_CODES)[number];

export const DOAA_DAY_TO_INDEX: Record<string, number> = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};

export interface DoaaParsedClassEntry {
  id: string;
  dayIndex: number;
  startMinutes: number;
  endMinutes: number;
  courseCode: string;
  courseTitle: string;
  room?: string;
  slotName?: string;
  instructor?: string;
  timingLabel?: string;
}

export interface RoomSlotStatus {
  busy: boolean;
  course?: string;
}

export interface RoomSlotBlock {
  startHour: number;
  endHour: number;
  hours: number[];
  busy: boolean;
  course?: string;
}

/**
 * Merges contiguous hourly room slots with the same availability type
 * (free with free, busy with busy) into ranged blocks.
 * Never merges across gaps such as the 13:00 - 14:00 lunch break.
 */
export function mergeRoomSlotBlocks(
  hours: number[],
  slots: Record<number, RoomSlotStatus>
): RoomSlotBlock[] {
  const sortedHours = [...hours].sort((a, b) => a - b);
  const blocks: RoomSlotBlock[] = [];

  for (const hour of sortedHours) {
    const slot = slots[hour];
    const busy = !!slot?.busy;
    const course = busy ? slot?.course?.trim() || undefined : undefined;
    const prev = blocks[blocks.length - 1];

    const canMerge = prev && prev.endHour === hour && prev.busy === busy;

    if (canMerge) {
      prev.endHour = hour + 1;
      prev.hours.push(hour);
      if (course) {
        const existing = prev.course ? prev.course.split(', ') : [];
        if (!existing.includes(course)) {
          existing.push(course);
          prev.course = existing.join(', ');
        }
      }
    } else {
      blocks.push({
        startHour: hour,
        endHour: hour + 1,
        hours: [hour],
        busy,
        course,
      });
    }
  }

  return blocks;
}

export interface RoomDayEntry {
  room: string;
  building: string;
  seats: number;
  roomType: string;
  slots: Record<number, RoomSlotStatus>;
}

export interface RoomAvailabilityData {
  semester: string;
  fetchedAt: string;
  sourceUrl: string;
  hours: number[];
  buildings: string[];
  days: Record<DoaaDayCode, RoomDayEntry[]>;
}

export interface DoaaFilterOption {
  value: string;
  label: string;
  shortLabel: string;
}

export interface DoaaCourseEntry {
  id: string;
  code: string;
  courseCode: string;
  batchLabel?: string;
  title: string;
  timing: string;
  room: string;
  instructor: string;
  dept: string;
  levels: string[];
  cohorts: string[];
  kind: 'lecture' | 'lab';
  days: DoaaDayCode[];
  sessions: Array<{ day: DoaaDayCode; hour: number }>;
}

export interface DoaaCourseCatalogData {
  semester: string;
  fetchedAt: string;
  sourceUrl: string;
  departments: DoaaFilterOption[];
  levels: DoaaFilterOption[];
  cohorts: string[];
  courses: DoaaCourseEntry[];
}

interface MineDataPayload {
  salt: string;
  s: Record<string, string>;
}

interface MineWeekItem {
  c: string;
  w: Array<[string, number]>;
  r?: string;
}

interface CourseMeta {
  code: string;
  title: string;
  timing: string;
  room: string;
  instructor: string;
}

/**
 * Exact JS port of DOAA's services/myclasses.py cyrb53 hash function
 * used to look up and XOR-unseal a student's class IDs by roll number.
 */
export function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * Quick structural check that an HTML string looks like a DOAA interactive timetable page.
 */
export function isValidDoaaTimetableHtml(html: string): boolean {
  if (!html || html.length < 256) return false;
  const lower = html.toLowerCase();
  if (!lower.includes('<html') && !lower.includes('<!doctype html')) return false;
  return (
    html.includes('id="mine-week-data"') ||
    html.includes("id='mine-week-data'") ||
    html.includes('data-view="free"')
  );
}

/**
 * Extracts the semester label (e.g. "2026-2027-II") from the page heading or title.
 */
export function parseSemesterFromDoaaHtml(html: string): string {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const raw = HtmlParser.stripHtml(h1Match?.[1] || titleMatch?.[1] || '');
  const semMatch = raw.match(/(\d{4}\s*[-–]\s*\d{4}\s*[-–]\s*(?:I{1,3}|IV|\d+))/i);
  return semMatch ? semMatch[1].replace(/\s+/g, '') : raw.replace(/^Class\s+Timetable\s*/i, '').trim();
}

function extractScriptJson<T>(html: string, id: string): T | null {
  const pattern = new RegExp(
    `<script[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)<\\/script>`,
    'i'
  );
  const match = html.match(pattern);
  if (!match || !match[1]) return null;
  try {
    return JSON.parse(match[1]) as T;
  } catch {
    return null;
  }
}

function parseMineCourseMetadata(html: string): Record<string, CourseMeta> {
  const metaMap: Record<string, CourseMeta> = {};
  const mineIdx = html.search(/<div[^>]*class=["'][^"']*view[^"']*["'][^>]*data-view=["']mine["'][^>]*>/i);
  const searchRegion = mineIdx !== -1 ? html.slice(mineIdx) : html;
  const rowRegex = /<tr[^>]*\bdata-c=["'](\d+)["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(searchRegion)) !== null) {
    const id = rowMatch[1];
    if (metaMap[id]) continue;
    const tds = Array.from(rowMatch[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
      HtmlParser.stripHtml(m[1])
    );
    if (tds.length >= 2) {
      metaMap[id] = {
        code: tds[0] || '',
        title: tds[1] || tds[0] || '',
        timing: tds[2] || '',
        room: tds[3] || '',
        instructor: tds[4] || '',
      };
    }
  }
  return metaMap;
}

/**
 * Splits "BIO206 [Batch 1]" into { courseCode: "BIO206", batchLabel: "Batch 1" }.
 */
export function splitCourseCodeAndBatch(rawCode: string): {
  courseCode: string;
  batchLabel?: string;
} {
  const cleaned = rawCode.trim();
  const batchMatch = cleaned.match(/^(.+?)\s*\[([^\]]+)\]$/);
  if (batchMatch) {
    return {
      courseCode: batchMatch[1].replace(/\s+/g, '').toUpperCase(),
      batchLabel: batchMatch[2].trim(),
    };
  }
  return {
    courseCode: cleaned.replace(/\s+/g, '').toUpperCase(),
  };
}

/**
 * Merges consecutive hourly slots on the same day for the same course/batch/room
 * (e.g. a 4-hour lab 14:00..17:55 becomes one block instead of four stacked cards).
 */
function mergeConsecutiveBlocks(entries: DoaaParsedClassEntry[]): DoaaParsedClassEntry[] {
  const sorted = [...entries].sort(
    (a, b) =>
      a.dayIndex - b.dayIndex ||
      a.courseCode.localeCompare(b.courseCode) ||
      (a.slotName || '').localeCompare(b.slotName || '') ||
      (a.room || '').localeCompare(b.room || '') ||
      a.startMinutes - b.startMinutes
  );

  const merged: DoaaParsedClassEntry[] = [];
  for (const item of sorted) {
    const prev = merged[merged.length - 1];
    const isContiguous =
      prev &&
      prev.dayIndex === item.dayIndex &&
      prev.courseCode === item.courseCode &&
      (prev.slotName || '') === (item.slotName || '') &&
      (prev.room || '') === (item.room || '') &&
      item.startMinutes - prev.endMinutes <= 10;

    if (isContiguous) {
      prev.endMinutes = Math.max(prev.endMinutes, item.endMinutes);
    } else {
      merged.push({ ...item });
    }
  }

  return merged.sort(
    (a, b) =>
      a.dayIndex - b.dayIndex ||
      a.startMinutes - b.startMinutes ||
      a.courseCode.localeCompare(b.courseCode)
  );
}

/**
 * Decodes a student's enrolled timetable directly from the DOAA HTML page using their roll number.
 * Returns null if the roll number is not present or the HTML lacks #mine-data / #mine-week-data.
 */
export function decodeStudentTimetableFromDoaaHtml(
  html: string,
  rawRollNumber: string
): { semester: string; entries: DoaaParsedClassEntry[] } | null {
  const roll = (rawRollNumber || '').replace(/\s+/g, '').toUpperCase();
  if (!roll) return null;

  const mineData = extractScriptJson<MineDataPayload>(html, 'mine-data');
  const mineWeek = extractScriptJson<Record<string, MineWeekItem>>(html, 'mine-week-data');
  if (!mineData || !mineData.salt || !mineData.s || !mineWeek) {
    return null;
  }

  const lookupKey = cyrb53(`${mineData.salt}|id|${roll}`, 7).toString(36);
  const sealed = mineData.s[lookupKey];
  if (typeof sealed !== 'string' || sealed.length === 0) {
    return null;
  }

  let decoded = '';
  for (let at = 0; at * 2 < sealed.length; at += 1) {
    const byteVal = parseInt(sealed.substr(at * 2, 2), 16);
    if (!Number.isFinite(byteVal)) return null;
    decoded += String.fromCharCode(byteVal ^ (cyrb53(`${mineData.salt}|k${at}|${roll}`, 11) & 255));
  }

  const halves = decoded.split('|');
  const classIds = halves[0] ? halves[0].split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (classIds.length === 0) {
    return null;
  }

  const metaMap = parseMineCourseMetadata(html);
  const rawEntries: DoaaParsedClassEntry[] = [];

  for (const id of classIds) {
    const item = mineWeek[id];
    if (!item || !Array.isArray(item.w)) continue;

    const meta = metaMap[id];
    const { courseCode, batchLabel } = splitCourseCodeAndBatch(item.c || meta?.code || '');
    if (!courseCode) continue;

    const slotLabelMatch = meta?.timing?.match(/Slot\s+([A-Z0-9+]+)/i);
    const slotName = batchLabel || (slotLabelMatch ? `Slot ${slotLabelMatch[1]}` : undefined);
    const room = (item.r || meta?.room || '').trim() || undefined;
    const courseTitle = (meta?.title || item.c || courseCode).trim();

    for (const pair of item.w) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const dayCode = String(pair[0]).toUpperCase();
      const hour = Number(pair[1]);
      const dayIndex = DOAA_DAY_TO_INDEX[dayCode];
      if (dayIndex === undefined || !Number.isFinite(hour) || hour < 0 || hour > 23) continue;

      rawEntries.push({
        id: `doaa_${courseCode}_${dayCode}_${hour}_${batchLabel || 'all'}`.replace(/\s+/g, '_'),
        dayIndex,
        startMinutes: hour * 60,
        endMinutes: hour * 60 + 55,
        courseCode,
        courseTitle,
        room,
        slotName,
        instructor: meta?.instructor || undefined,
        timingLabel: meta?.timing || undefined,
      });
    }
  }

  if (rawEntries.length === 0) {
    return null;
  }

  return {
    semester: parseSemesterFromDoaaHtml(html),
    entries: mergeConsecutiveBlocks(rawEntries),
  };
}

/**
 * Extracts hourly Room Availability across MON–FRI from the `data-view="free"` section.
 */
export function parseRoomAvailabilityFromDoaaHtml(
  html: string,
  sourceUrl: string = DOAA_CLASS_TIMETABLE_URL
): RoomAvailabilityData | null {
  const freeMatch = html.match(/<div[^>]*class=["'][^"']*view[^"']*["'][^>]*data-view=["']free["'][^>]*>/i);
  if (!freeMatch || freeMatch.index === undefined) return null;

  const afterFree = html.slice(freeMatch.index);
  const nextViewIdx = afterFree.search(/<div[^>]*class=["'][^"']*view(?:\s+on)?["'][^>]*data-view=["'](?!free["'])/i);
  const freeHtml = nextViewIdx > 0 ? afterFree.slice(0, nextViewIdx) : afterFree;

  const days: Record<DoaaDayCode, RoomDayEntry[]> = {
    MON: [],
    TUE: [],
    WED: [],
    THU: [],
    FRI: [],
  };
  const buildingSet = new Set<string>();
  const hourSet = new Set<number>();

  const dayBlockRegex = /<div[^>]*class=["'][^"']*free-day[^"']*["'][^>]*data-day=["'](MON|TUE|WED|THU|FRI)["'][^>]*>([\s\S]*?)<\/table>/gi;
  let dayMatch: RegExpExecArray | null;

  while ((dayMatch = dayBlockRegex.exec(freeHtml)) !== null) {
    const dayCode = dayMatch[1].toUpperCase() as DoaaDayCode;
    const tableChunk = dayMatch[2];
    const rowRegex = /<tr[^>]*\bdata-b=["']([^"']*)["'][^>]*\bdata-t=["']([^"']*)["'][^>]*\bdata-s=["']([^"']*)["'][^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch: RegExpExecArray | null;

    while ((rowMatch = rowRegex.exec(tableChunk)) !== null) {
      const building = HtmlParser.stripHtml(rowMatch[1]);
      const roomType = HtmlParser.stripHtml(rowMatch[2]);
      const seats = parseInt(rowMatch[3], 10) || 0;
      const rowBody = rowMatch[4];

      const roomTh = rowBody.match(/<th[^>]*>([\s\S]*?)<\/th>/i);
      const room = HtmlParser.stripHtml(roomTh?.[1] || '');
      if (!room) continue;

      if (building) buildingSet.add(building);

      const slots: Record<number, RoomSlotStatus> = {};
      const cellRegex = /<td[^>]*class=["']([^"']*)["'][^>]*data-h=["'](\d+)["'][^>]*>([\s\S]*?)<\/td>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
        const cls = cellMatch[1].toLowerCase();
        const hour = parseInt(cellMatch[2], 10);
        if (!Number.isFinite(hour)) continue;
        hourSet.add(hour);
        const courseText = HtmlParser.stripHtml(cellMatch[3]);
        const isBusy = cls.includes('busy') || courseText.length > 0;
        slots[hour] = {
          busy: isBusy,
          ...(isBusy && courseText ? { course: courseText } : {}),
        };
      }

      days[dayCode].push({
        room,
        building,
        seats,
        roomType,
        slots,
      });
    }
  }

  const totalRooms = Object.values(days).reduce((sum, list) => sum + list.length, 0);
  if (totalRooms === 0) return null;

  return {
    semester: parseSemesterFromDoaaHtml(html),
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    hours: Array.from(hourSet).sort((a, b) => a - b),
    buildings: Array.from(buildingSet).sort(),
    days,
  };
}

function parseFilterOptions(sectionHtml: string, key: string): DoaaFilterOption[] {
  const filterRegex = new RegExp(
    `<details[^>]*\\bclass=["'][^"']*filter[^"']*["'][^>]*\\bdata-key=["']${key}["'][^>]*>([\\s\\S]*?)<\\/details>`,
    'i'
  );
  const match = sectionHtml.match(filterRegex);
  if (!match) return [];

  const options: DoaaFilterOption[] = [];
  const labelRegex = /<label[^>]*>\s*<input[^>]*\bvalue=["']([^"']*)["'][^>]*>([\s\S]*?)<\/label>/gi;
  let optMatch: RegExpExecArray | null;
  while ((optMatch = labelRegex.exec(match[1])) !== null) {
    const value = HtmlParser.stripHtml(optMatch[1]);
    const label = HtmlParser.stripHtml(optMatch[2]);
    if (!value || !label) continue;
    const colonIdx = label.indexOf(':');
    const shortLabel =
      colonIdx > 0
        ? label.slice(0, colonIdx).trim()
        : label.replace(/\s+level$/i, '').trim();
    options.push({ value, label, shortLabel });
  }
  return options;
}

/**
 * Extracts all classes plus department, level, kind, and cohort filter metadata
 * from the `data-view="list"` section (cross-referenced with `#mine-week-data` for days/hours).
 */
export function parseCourseCatalogFromDoaaHtml(
  html: string,
  sourceUrl: string = DOAA_CLASS_TIMETABLE_URL
): DoaaCourseCatalogData | null {
  const listMatch = html.match(/<div[^>]*class=["'][^"']*view(?:\s+on)?["'][^>]*data-view=["']list["'][^>]*>/i);
  if (!listMatch || listMatch.index === undefined) return null;

  const afterList = html.slice(listMatch.index);
  const nextViewIdx = afterList.search(/<div[^>]*class=["'][^"']*view(?:\s+on)?["'][^>]*data-view=["'](?!list["'])/i);
  const listHtml = nextViewIdx > 0 ? afterList.slice(0, nextViewIdx) : afterList;

  const departments = parseFilterOptions(listHtml, 'dept');
  const levels = parseFilterOptions(listHtml, 'level');
  const mineWeek = extractScriptJson<Record<string, MineWeekItem>>(html, 'mine-week-data') || {};

  const cohortSet = new Set<string>();
  const courses: DoaaCourseEntry[] = [];
  const rowRegex = /<tr([^>]*\bdata-c=["'](\d+)["'][^>]*)>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(listHtml)) !== null) {
    const attrs = rowMatch[1];
    const id = rowMatch[2];
    const body = rowMatch[3];

    const getAttr = (name: string): string => {
      const m = attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'));
      return m ? HtmlParser.stripHtml(m[1]) : '';
    };

    const tds = Array.from(body.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
      HtmlParser.stripHtml(m[1])
    );
    if (tds.length < 2) continue;

    const rawCode = tds[0] || '';
    const { courseCode, batchLabel } = splitCourseCodeAndBatch(rawCode);
    const title = tds[1] || rawCode;
    const timing = tds[2] || '';
    const room = tds[3] || '';
    const instructor = tds[4] || getAttr('data-by') || '';

    const dept = getAttr('data-dept');
    const rowLevels = getAttr('data-levels')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const rowCohorts = getAttr('data-cohorts')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    rowCohorts.forEach((c) => cohortSet.add(c));

    const rawKind = getAttr('data-kind').toLowerCase();
    const kind: 'lecture' | 'lab' =
      rawKind === 'lab' || /\blab\b/i.test(room) || /\bbatch\s+\d+/i.test(rawCode)
        ? 'lab'
        : 'lecture';

    const weekItem = mineWeek[id];
    const sessions: Array<{ day: DoaaDayCode; hour: number }> = [];
    const daySet = new Set<DoaaDayCode>();
    if (weekItem && Array.isArray(weekItem.w)) {
      for (const pair of weekItem.w) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const day = String(pair[0]).toUpperCase() as DoaaDayCode;
        const hour = Number(pair[1]);
        if (DOAA_DAY_CODES.includes(day) && Number.isFinite(hour)) {
          daySet.add(day);
          sessions.push({ day, hour });
        }
      }
    }

    courses.push({
      id,
      code: rawCode,
      courseCode,
      ...(batchLabel ? { batchLabel } : {}),
      title,
      timing,
      room,
      instructor,
      dept,
      levels: rowLevels,
      cohorts: rowCohorts,
      kind,
      days: DOAA_DAY_CODES.filter((d) => daySet.has(d)),
      sessions,
    });
  }

  if (courses.length === 0) return null;

  return {
    semester: parseSemesterFromDoaaHtml(html),
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    departments,
    levels,
    cohorts: Array.from(cohortSet).sort((a, b) => a.localeCompare(b)),
    courses,
  };
}
