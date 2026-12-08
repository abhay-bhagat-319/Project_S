import AsyncStorage from '@react-native-async-storage/async-storage';

export interface CourseDetail {
  courseCode: string;
  courseTitle: string;
  credits: string;
  slot: string;
  instructors: string;
  tutors?: string;
  teachingAssistants?: string;
  prerequisites?: string;
  otherPrerequisites?: string;
  learningObjectives: string[];
  textBooks: string[];
  referenceBooks: string[];
  content: string;
  remark?: string;
}

export interface CourseSRSStatus {
  midSemAvailable: boolean;
  midSemUrl?: string;
  endSemAvailable: boolean;
  endSemUrl?: string;
}

export interface Course {
  courseCode: string;
  courseTitle: string;
  instructor: string;
  srsStatus?: CourseSRSStatus;
}

export interface ReportItem {
  id: string;
  type: string;
  sem: string;
  annotation: string;
  file: string;
  show?: boolean;
  isCached?: boolean;
  localUri?: string;
  fileSizeBytes?: number;
  fileSizeFormatted?: string;
}

export interface CourseMarkItem {
  componentName: string;
  value: string;
  remarks?: string;
}

export interface CourseMarksData {
  courseCode: string;
  courseTitle?: string;
  components: CourseMarkItem[];
  lastUpdated?: string;
  emptyMessage?: string;
}

export interface TimetableEntry {
  id: string;
  dayIndex: number;
  startMinutes: number;
  endMinutes: number;
  courseCode: string;
  courseTitle: string;
  room?: string;
  slotName?: string;
  type: 'class' | 'break' | 'custom';
  color?: string;
  source: 'shiksha' | 'default' | 'user';
}

export interface UnslottedCourse {
  courseCode: string;
  courseTitle: string;
}

export interface TimetableData {
  semester: string;
  fetchedAt: string;
  baselineSignature: string;
  baselineEntries: TimetableEntry[];
  entries: TimetableEntry[];
  unslottedCourses: UnslottedCourse[];
  hasCustomEdits: boolean;
}

export const DEFAULT_TIMETABLE_PALETTE = [
  '#8B78FF',
  '#60CC77',
  '#F99FC6',
  '#38BDF8',
  '#FBBF24',
  '#FB7185',
  '#A78BFA',
  '#34D399',
];

export function buildDefaultLunchEntries(): TimetableEntry[] {
  return [0, 1, 2, 3, 4].map((dayIndex) => ({
    id: `default_lunch_${dayIndex}`,
    dayIndex,
    startMinutes: 13 * 60,
    endMinutes: 14 * 60,
    courseCode: 'LUNCH',
    courseTitle: 'Lunch Break',
    type: 'break',
    color: '#FBBF24',
    source: 'default',
  }));
}

const KEY_PROFILE_DATA = 'shiksha_cache_profile';
const KEY_ATTENDANCE_DATA = 'shiksha_cache_attendance';
const KEY_COURSES_DATA = 'shiksha_cache_courses';
const KEY_COURSE_DETAILS = 'shiksha_cache_course_details';
const KEY_COURSE_MARKS_PREFIX = 'shiksha_cache_marks_';
const KEY_REPORTS_DATA = 'shiksha_cache_reports';
const KEY_TIMETABLE_DATA = 'shiksha_cache_timetable';
const KEY_LAST_SYNC_TIME = 'shiksha_last_sync_time';

export interface ProfileData {
  name: string;
  roll: string;
  dept: string;
  passedCourses: string[];
  failedCourses: string[];
  performance: Array<{
    sem: string;
    spi: number;
    cpi: number;
  }>;
  photoUrl?: string;
  photoBase64?: string;
}

export interface AttendanceRecord {
  date: string;
  status: string;
}

export interface AttendanceItem {
  courseCode: string;
  courseTitle: string;
  instructor: string;
  present: number;
  absent: number;
  percentage: number;
  totalClasses: number;
  records?: AttendanceRecord[];
  // Calculations
  xMiss?: number;
  yAttend?: number;
  srsStatus?: CourseSRSStatus;
}

export interface AttendanceData {
  items: AttendanceItem[];
  timestamp: string;
}

import { UpdateService } from './UpdateService';

export interface CacheStats {
  totalBytes: number;
  formatted: string;
  memoryBytes: number;
  diskBytes: number;
}

export const CacheService = {
  /**
   * Cache student profile details & performance trends
   */
  async cacheProfileData(data: ProfileData): Promise<void> {
    await AsyncStorage.setItem(KEY_PROFILE_DATA, JSON.stringify(data));
  },

  /**
   * Retrieve cached profile data
   */
  async getCachedProfileData(): Promise<ProfileData | null> {
    const raw = await AsyncStorage.getItem(KEY_PROFILE_DATA);
    return raw ? JSON.parse(raw) : null;
  },

  /**
   * Cache course attendance tables and calculations
   */
  async cacheAttendanceData(data: AttendanceData): Promise<void> {
    await AsyncStorage.setItem(KEY_ATTENDANCE_DATA, JSON.stringify(data));
  },

  /**
   * Retrieve cached attendance data
   */
  async getCachedAttendanceData(): Promise<AttendanceData | null> {
    const raw = await AsyncStorage.getItem(KEY_ATTENDANCE_DATA);
    return raw ? JSON.parse(raw) : null;
  },

  /**
   * Cache registered courses list
   */
  async cacheCoursesData(courses: Course[]): Promise<void> {
    await AsyncStorage.setItem(KEY_COURSES_DATA, JSON.stringify(courses));
  },

  /**
   * Retrieve cached registered courses list
   */
  async getCachedCoursesData(): Promise<Course[] | null> {
    const raw = await AsyncStorage.getItem(KEY_COURSES_DATA);
    return raw ? JSON.parse(raw) : null;
  },

  /**
   * Cache detailed course metadata & syllabi
   */
  async cacheCourseDetails(details: Record<string, CourseDetail>): Promise<void> {
    await AsyncStorage.setItem(KEY_COURSE_DETAILS, JSON.stringify(details));
  },

  /**
   * Retrieve cached course details
   */
  async getCachedCourseDetails(): Promise<Record<string, CourseDetail> | null> {
    const raw = await AsyncStorage.getItem(KEY_COURSE_DETAILS);
    return raw ? JSON.parse(raw) : null;
  },

  /**
   * Cache student grade reports metadata
   */
  async cacheReportsData(reports: ReportItem[]): Promise<void> {
    await AsyncStorage.setItem(KEY_REPORTS_DATA, JSON.stringify(reports));
  },

  /**
   * Retrieve cached student grade reports metadata
   */
  async getCachedReportsData(): Promise<ReportItem[] | null> {
    const raw = await AsyncStorage.getItem(KEY_REPORTS_DATA);
    return raw ? JSON.parse(raw) : null;
  },

  async cacheTimetableData(data: TimetableData): Promise<void> {
    await AsyncStorage.setItem(KEY_TIMETABLE_DATA, JSON.stringify(data));
  },

  async getCachedTimetableData(): Promise<TimetableData | null> {
    try {
      const raw = await AsyncStorage.getItem(KEY_TIMETABLE_DATA);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /**
   * Save the last successful sync time
   */
  async setLastSyncTime(timestamp: number): Promise<void> {
    await AsyncStorage.setItem(KEY_LAST_SYNC_TIME, timestamp.toString());
  },

  /**
   * Get the last successful sync time (returns 0 if never synced)
   */
  async getLastSyncTime(): Promise<number> {
    const raw = await AsyncStorage.getItem(KEY_LAST_SYNC_TIME);
    return raw ? parseInt(raw, 10) : 0;
  },

  /**
   * Verify if sync is cooled down (true if more than 24 hours have passed)
   */
  async isSyncCooledDown(): Promise<boolean> {
    const lastSync = await this.getLastSyncTime();
    if (lastSync === 0) return true;
    const now = Date.now();
    const cooldownMs = 24 * 60 * 60 * 1000; // 24 Hours
    return now - lastSync >= cooldownMs;
  },

  /**
   * Calculates total cache footprint across AsyncStorage data and FileSystem APK downloads
   */
  async getCacheStats(): Promise<CacheStats> {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      let memoryBytes = 0;
      for (const k of allKeys) {
        if (k.startsWith('shiksha_') || k.startsWith('project_s_')) {
          const item = await AsyncStorage.getItem(k);
          if (item) {
            memoryBytes += item.length * 2;
          }
        }
      }

      let diskBytes = 0;
      try {
        diskBytes += await UpdateService.getTotalUpdateStorageBytes();
      } catch {}
      try {
        const { ReportsService } = require('./ReportsService');
        diskBytes += await ReportsService.getTotalReportsStorageBytes();
      } catch {}
      try {
        const { AcademicDocsService } = require('./AcademicDocsService');
        diskBytes += await AcademicDocsService.getTotalDocsStorageBytes();
      } catch {}

      const totalBytes = memoryBytes + diskBytes;

      let formatted = '0 KB';
      if (totalBytes > 1024 * 1024) {
        formatted = `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`;
      } else if (totalBytes > 0) {
        formatted = `${Math.max(1, Math.round(totalBytes / 1024))} KB`;
      }

      return { totalBytes, formatted, memoryBytes, diskBytes };
    } catch {
      return { totalBytes: 0, formatted: '0 KB', memoryBytes: 0, diskBytes: 0 };
    }
  },

  /**
   * Cache course marks data for an individual course
   */
  async cacheCourseMarks(courseCode: string, data: CourseMarksData): Promise<void> {
    try {
      await AsyncStorage.setItem(`${KEY_COURSE_MARKS_PREFIX}${courseCode}`, JSON.stringify(data));
    } catch (e) {
      console.error('Error caching course marks:', e);
    }
  },

  /**
   * Get cached course marks data for an individual course
   */
  async getCachedCourseMarks(courseCode: string): Promise<CourseMarksData | null> {
    try {
      const raw = await AsyncStorage.getItem(`${KEY_COURSE_MARKS_PREFIX}${courseCode}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /**
   * Clear all cache on logout or user reset (wipes AsyncStorage, update files, and report files)
   */
  async clearCache(): Promise<void> {
    const baseKeys = [
      KEY_PROFILE_DATA,
      KEY_ATTENDANCE_DATA,
      KEY_COURSES_DATA,
      KEY_COURSE_DETAILS,
      KEY_REPORTS_DATA,
      KEY_TIMETABLE_DATA,
      KEY_LAST_SYNC_TIME,
      'project_s_academic_docs_metadata_v1',
    ];
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const dynamicKeys = allKeys.filter((k) => k.startsWith(KEY_COURSE_MARKS_PREFIX));
      await AsyncStorage.multiRemove([...baseKeys, ...dynamicKeys]);
    } catch {
      for (const k of baseKeys) {
        await AsyncStorage.removeItem(k);
      }
    }
    await UpdateService.clearAllUpdateFiles();
    try {
      const { ReportsService } = require('./ReportsService');
      await ReportsService.clearAllReportFiles();
    } catch { }
    try {
      const { AcademicDocsService } = require('./AcademicDocsService');
      await AcademicDocsService.clearAllDocsFiles();
    } catch { }
  },
};

