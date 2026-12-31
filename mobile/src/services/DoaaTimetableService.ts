import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

import {
  DOAA_CLASS_TIMETABLE_URL,
  DoaaCourseCatalogData,
  RoomAvailabilityData,
  decodeStudentTimetableFromDoaaHtml,
  isValidDoaaTimetableHtml,
  parseCourseCatalogFromDoaaHtml,
  parseRoomAvailabilityFromDoaaHtml,
} from '../utils/doaaTimetableParser';
import {
  DEFAULT_TIMETABLE_PALETTE,
  TimetableData,
  TimetableEntry,
  buildDefaultLunchEntries,
} from './CacheService';
import { AcademicDocsService } from './AcademicDocsService';

export const KEY_ROOM_AVAILABILITY = 'project_s_room_availability_v1';
export const KEY_COURSE_CATALOG = 'project_s_course_catalog_v1';
const CLASS_TIMETABLE_DOC_ID = 'class_timetable';

export class DoaaTimetableService {
  private static inFlightHtmlFetch: Promise<string> | null = null;

  public static getHtmlLocalPath(): string {
    return AcademicDocsService.getDocLocalPath(CLASS_TIMETABLE_DOC_ID);
  }

  public static async getCachedRoomAvailability(): Promise<RoomAvailabilityData | null> {
    try {
      const raw = await AsyncStorage.getItem(KEY_ROOM_AVAILABILITY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as RoomAvailabilityData;
      if (!parsed || !parsed.days || !Array.isArray(parsed.hours)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public static async saveRoomAvailability(data: RoomAvailabilityData): Promise<void> {
    try {
      await AsyncStorage.setItem(KEY_ROOM_AVAILABILITY, JSON.stringify(data));
    } catch (e) {
      console.warn('[DoaaTimetableService] Failed to cache room availability:', e);
    }
  }

  public static async getCachedCourseCatalog(): Promise<DoaaCourseCatalogData | null> {
    try {
      const raw = await AsyncStorage.getItem(KEY_COURSE_CATALOG);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DoaaCourseCatalogData;
      if (!parsed || !Array.isArray(parsed.courses)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public static async saveCourseCatalog(data: DoaaCourseCatalogData): Promise<void> {
    try {
      await AsyncStorage.setItem(KEY_COURSE_CATALOG, JSON.stringify(data));
    } catch (e) {
      console.warn('[DoaaTimetableService] Failed to cache course catalog:', e);
    }
  }

  /**
   * Returns cached HTML text from disk if present and valid.
   */
  public static async readCachedHtml(): Promise<string | null> {
    try {
      const path = this.getHtmlLocalPath();
      const info = await FileSystem.getInfoAsync(path);
      if (!info.exists || info.isDirectory || (info.size ?? 0) < 512) {
        return null;
      }
      const html = await FileSystem.readAsStringAsync(path);
      return isValidDoaaTimetableHtml(html) ? html : null;
    } catch {
      return null;
    }
  }

  private static async getEffectiveSourceUrl(): Promise<string> {
    try {
      const docs = await AcademicDocsService.getAcademicDocs();
      return docs.find((d) => d.id === CLASS_TIMETABLE_DOC_ID)?.url || DOAA_CLASS_TIMETABLE_URL;
    } catch {
      return DOAA_CLASS_TIMETABLE_URL;
    }
  }

  /**
   * Downloads the live DOAA HTML timetable into the shared AcademicDocs cache,
   * auto-detecting revised timetable URLs from the DOAA schedule page,
   * validates it, and updates cached RoomAvailabilityData + DoaaCourseCatalogData.
   * Deduplicates concurrent calls into one single network download.
   */
  public static async fetchAndCacheHtml(
    onProgress?: (fraction: number) => void
  ): Promise<string> {
    if (this.inFlightHtmlFetch) {
      return this.inFlightHtmlFetch;
    }

    this.inFlightHtmlFetch = (async (): Promise<string> => {
      const discovered = await AcademicDocsService.resolveLatestClassTimetableUrl();
      if (discovered) {
        await AcademicDocsService.applyDiscoveredClassTimetableUrl(discovered);
      }

      const path = await AcademicDocsService.downloadDoc(CLASS_TIMETABLE_DOC_ID, onProgress);
      const html = await FileSystem.readAsStringAsync(path);
      if (!isValidDoaaTimetableHtml(html)) {
        throw new Error('Downloaded timetable HTML is invalid.');
      }

      const sourceUrl = await this.getEffectiveSourceUrl();

      const roomData = parseRoomAvailabilityFromDoaaHtml(html, sourceUrl);
      if (roomData) {
        await this.saveRoomAvailability(roomData);
      }

      const catalogData = parseCourseCatalogFromDoaaHtml(html, sourceUrl);
      if (catalogData) {
        await this.saveCourseCatalog(catalogData);
      }

      return html;
    })();

    try {
      return await this.inFlightHtmlFetch;
    } finally {
      this.inFlightHtmlFetch = null;
    }
  }

  /**
   * Loads both RoomAvailabilityData and DoaaCourseCatalogData in a single pass
   * (one download at most when forceRefresh=true).
   */
  public static async loadAllData(
    options: { forceRefresh?: boolean; onProgress?: (fraction: number) => void } = {}
  ): Promise<{
    rooms: RoomAvailabilityData | null;
    catalog: DoaaCourseCatalogData | null;
  }> {
    if (!options.forceRefresh) {
      const [cachedRooms, cachedCatalog] = await Promise.all([
        this.getCachedRoomAvailability(),
        this.getCachedCourseCatalog(),
      ]);
      if (cachedRooms && cachedCatalog) {
        return { rooms: cachedRooms, catalog: cachedCatalog };
      }

      const cachedHtml = await this.readCachedHtml();
      if (cachedHtml) {
        const sourceUrl = await this.getEffectiveSourceUrl();
        const rooms = parseRoomAvailabilityFromDoaaHtml(cachedHtml, sourceUrl);
        const catalog = parseCourseCatalogFromDoaaHtml(cachedHtml, sourceUrl);
        if (rooms) await this.saveRoomAvailability(rooms);
        if (catalog) await this.saveCourseCatalog(catalog);
        return { rooms: rooms ?? cachedRooms, catalog: catalog ?? cachedCatalog };
      }
    }

    const html = await this.fetchAndCacheHtml(options.onProgress);
    const sourceUrl = await this.getEffectiveSourceUrl();
    const rooms = parseRoomAvailabilityFromDoaaHtml(html, sourceUrl);
    const catalog = parseCourseCatalogFromDoaaHtml(html, sourceUrl);
    return { rooms, catalog };
  }

  /**
   * Returns DoaaCourseCatalogData (all classes + filters) from cache, or downloads/parses if missing or forced.
   */
  public static async getCourseCatalog(
    options: { forceRefresh?: boolean; onProgress?: (fraction: number) => void } = {}
  ): Promise<DoaaCourseCatalogData | null> {
    if (!options.forceRefresh) {
      const cached = await this.getCachedCourseCatalog();
      if (cached) return cached;

      const cachedHtml = await this.readCachedHtml();
      if (cachedHtml) {
        const sourceUrl = await this.getEffectiveSourceUrl();
        const parsed = parseCourseCatalogFromDoaaHtml(cachedHtml, sourceUrl);
        if (parsed) {
          await this.saveCourseCatalog(parsed);
          return parsed;
        }
      }
    }

    const html = await this.fetchAndCacheHtml(options.onProgress);
    const sourceUrl = await this.getEffectiveSourceUrl();
    const parsed = parseCourseCatalogFromDoaaHtml(html, sourceUrl);
    if (parsed) {
      await this.saveCourseCatalog(parsed);
    }
    return parsed;
  }

  /**
   * Returns RoomAvailabilityData from cache, or downloads/parses the DOAA HTML if missing or forced.
   */
  public static async getRoomAvailability(
    options: { forceRefresh?: boolean; onProgress?: (fraction: number) => void } = {}
  ): Promise<RoomAvailabilityData | null> {
    if (!options.forceRefresh) {
      const cached = await this.getCachedRoomAvailability();
      if (cached) return cached;

      // Try parsing from already-downloaded HTML file before hitting network
      const cachedHtml = await this.readCachedHtml();
      if (cachedHtml) {
        const sourceUrl = await this.getEffectiveSourceUrl();
        const parsed = parseRoomAvailabilityFromDoaaHtml(cachedHtml, sourceUrl);
        if (parsed) {
          await this.saveRoomAvailability(parsed);
          return parsed;
        }
      }
    }

    const html = await this.fetchAndCacheHtml(options.onProgress);
    const sourceUrl = await this.getEffectiveSourceUrl();
    const parsed = parseRoomAvailabilityFromDoaaHtml(html, sourceUrl);
    if (parsed) {
      await this.saveRoomAvailability(parsed);
    }
    return parsed;
  }

  /**
   * Attempts to decode the student's enrolled timetable from the DOAA interactive HTML page
   * using their roll number. Returns null if unavailable or if the roll number is not found.
   */
  public static async tryBuildTimetableForRoll(
    rollNumber: string,
    options: { forceRefresh?: boolean; shouldPersist?: () => boolean } = {}
  ): Promise<{
    semester: string;
    baselineEntries: TimetableEntry[];
    baselineSignature: string;
  } | null> {
    const normalizedRoll = (rollNumber || '').replace(/\s+/g, '').toUpperCase();
    if (!normalizedRoll) return null;

    let html: string | null = null;
    if (!options.forceRefresh) {
      html = await this.readCachedHtml();
    }
    if (!html) {
      try {
        html = await this.fetchAndCacheHtml();
      } catch (err) {
        console.log('[DoaaTimetableService] Live HTML fetch failed, trying cache:', err);
        html = await this.readCachedHtml();
      }
    }
    if (!html) return null;

    // Keep room availability and course catalog synced whenever we already have the HTML in memory
    if (!options.shouldPersist || options.shouldPersist()) {
      const sourceUrl = await this.getEffectiveSourceUrl();
      const roomData = parseRoomAvailabilityFromDoaaHtml(html, sourceUrl);
      if (roomData) {
        await this.saveRoomAvailability(roomData);
      }
      const catalogData = parseCourseCatalogFromDoaaHtml(html, sourceUrl);
      if (catalogData) {
        await this.saveCourseCatalog(catalogData);
      }
    }

    const decoded = decodeStudentTimetableFromDoaaHtml(html, normalizedRoll);
    if (!decoded || decoded.entries.length === 0) {
      return null;
    }

    const courseColorMap: Record<string, string> = {};
    let colorIdx = 0;

    const slottedEntries: TimetableEntry[] = decoded.entries.map((entry) => {
      if (!courseColorMap[entry.courseCode]) {
        courseColorMap[entry.courseCode] =
          DEFAULT_TIMETABLE_PALETTE[colorIdx % DEFAULT_TIMETABLE_PALETTE.length];
        colorIdx += 1;
      }
      return {
        id: entry.id,
        dayIndex: entry.dayIndex,
        startMinutes: entry.startMinutes,
        endMinutes: entry.endMinutes,
        courseCode: entry.courseCode,
        courseTitle: entry.courseTitle,
        room: entry.room,
        slotName: entry.slotName,
        type: 'class',
        color: courseColorMap[entry.courseCode],
        source: 'shiksha',
      };
    });

    const baselineEntries: TimetableEntry[] = [
      ...slottedEntries,
      ...buildDefaultLunchEntries(),
    ].sort(
      (a, b) =>
        a.dayIndex - b.dayIndex ||
        a.startMinutes - b.startMinutes ||
        a.courseCode.localeCompare(b.courseCode)
    );

    const baselineSignature = JSON.stringify({
      source: 'doaa_html',
      semester: decoded.semester,
      slotted: slottedEntries
        .map((e) => `${e.dayIndex}:${e.startMinutes}:${e.endMinutes}:${e.courseCode}:${e.room || ''}`)
        .sort(),
    });

    return {
      semester: decoded.semester,
      baselineEntries,
      baselineSignature,
    };
  }
}
