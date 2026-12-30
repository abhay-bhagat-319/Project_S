import { Platform, Linking } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DOAA_CLASS_TIMETABLE_URL,
  DOAA_SCHEDULE_PAGE_URL,
  extractLatestClassTimetableUrlFromScheduleHtml,
  isTrustedIiserbHtmlUrl,
  isValidDoaaTimetableHtml,
} from '../utils/doaaTimetableParser';

export type DocCategory = 'CALENDAR' | 'TIMETABLE' | 'EXAM' | 'HOLIDAYS';
export type DocFormat = 'pdf' | 'html';

export interface AcademicDoc {
  id: string;
  title: string;
  category: DocCategory;
  format?: DocFormat;
  description: string;
  url: string;
  fileName: string;
  isCached: boolean;
  localUri?: string;
  fileSizeBytes?: number;
  fileSizeFormatted?: string;
  etag?: string;
  lastModified?: string;
  lastCheckedAt?: string;
  isUpdating?: boolean;
}

const STORAGE_KEY_METADATA = 'project_s_academic_docs_metadata_v1';

export const DEFAULT_ACADEMIC_DOCS: AcademicDoc[] = [
  {
    id: 'acad_cal_general',
    title: 'Academic Calendar 2026',
    category: 'CALENDAR',
    description: 'Institute-wide schedule for continuing BS-MS / BS / MSc / PhD batches',
    url: 'https://www.iiserb.ac.in/assets/off_academic_affairs/schedule/Academic_Calendar_2026.pdf',
    fileName: 'Academic_Calendar_2026.pdf',
    isCached: false,
  },
  {
    id: 'acad_cal_1st_year',
    title: 'Academic Calendar 2026 (1st Year)',
    category: 'CALENDAR',
    description: 'BS / BTech / BS-MS 1st Year semester schedule and dates',
    url: 'https://www.iiserb.ac.in/assets/off_academic_affairs/schedule/Academic_Calendar_Seme_1st.pdf',
    fileName: 'Academic_Calendar_Seme_1st.pdf',
    isCached: false,
  },
  {
    id: 'class_timetable',
    title: 'Class Time Table 2026-27 (Sem II)',
    category: 'TIMETABLE',
    format: 'html',
    description: 'Interactive HTML timetable with My Classes, room grid & free rooms',
    url: DOAA_CLASS_TIMETABLE_URL,
    fileName: 'class_timetable_2026_2027_II_28_DEC.html',
    isCached: false,
  },
  {
    id: 'mid_sem_exam',
    title: 'Mid Semester Exam Schedule',
    category: 'EXAM',
    description: 'Mid-term examination schedule, slot distribution & rooms',
    url: 'https://acad.iiserb.ac.in/pdf/Mid_Sem_Schedule.pdf',
    fileName: 'Mid_Sem_Schedule.pdf',
    isCached: false,
  },
  {
    id: 'end_sem_exam',
    title: 'End Semester Exam Schedule',
    category: 'EXAM',
    description: 'End-term final examination schedule and venues',
    url: 'https://acad.iiserb.ac.in/pdf/End_Semester_Examination_Schedule.pdf',
    fileName: 'End_Semester_Examination_Schedule.pdf',
    isCached: false,
  },
  {
    id: 're_exam_schedule',
    title: 'Re-examination Schedule',
    category: 'EXAM',
    description: 'Supplementary and re-examination schedule',
    url: 'https://www.iiserb.ac.in/assets/all_upload/doaa/Re_examination_2026_Schedule.pdf',
    fileName: 'Re_examination_2026_Schedule.pdf',
    isCached: false,
  },
  {
    id: 'holidays_cal_2026',
    title: 'Holidays Calendar 2026',
    category: 'HOLIDAYS',
    description: 'Official IISER Bhopal annual holidays and restricted holidays',
    url: 'https://www.iiserb.ac.in/assets/all_upload/doaa/Holidays_Calendar_year_2026.pdf',
    fileName: 'Holidays_Calendar_year_2026.pdf',
    isCached: false,
  },
  {
    id: 'holidays_cal_2027',
    title: 'Holidays Calendar 2027',
    category: 'HOLIDAYS',
    description: 'Upcoming academic year holidays list',
    url: 'https://www.iiserb.ac.in/assets/all_upload/doaa/Holidays_Calendar_year_2027.pdf',
    fileName: 'Holidays_Calendar_year_2027.pdf',
    isCached: false,
  },
];

export class AcademicDocsService {
  private static inFlightDownloads = new Map<string, Promise<string>>();

  public static getDocsDirectory(): string {
    return `${FileSystem.documentDirectory || FileSystem.cacheDirectory}academic_docs/`;
  }

  public static getDocLocalPath(docId: string): string {
    const doc = DEFAULT_ACADEMIC_DOCS.find((d) => d.id === docId);
    const ext = doc?.format === 'html' ? 'html' : 'pdf';
    return `${this.getDocsDirectory()}${docId}.${ext}`;
  }

  public static formatBytes(bytes?: number): string {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(0)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(1)} MB`;
  }

  /**
   * Retrieves catalogue merged with cached local file info and metadata
   */
  public static async getAcademicDocs(): Promise<AcademicDoc[]> {
    try {
      const storedJson = await AsyncStorage.getItem(STORAGE_KEY_METADATA);
      const metadataMap: Record<string, Partial<AcademicDoc>> = storedJson ? JSON.parse(storedJson) : {};

      const docsDirectory = this.getDocsDirectory();
      const dirInfo = await FileSystem.getInfoAsync(docsDirectory);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(docsDirectory, { intermediates: true });
      }

      const results: AcademicDoc[] = [];

      for (const defaultDoc of DEFAULT_ACADEMIC_DOCS) {
        const meta = metadataMap[defaultDoc.id] || {};
        const localPath = this.getDocLocalPath(defaultDoc.id);
        const fileInfo = await FileSystem.getInfoAsync(localPath);

        const isCached = fileInfo.exists && !fileInfo.isDirectory && (fileInfo.size ?? 0) > 1024;
        const sizeBytes = isCached ? fileInfo.size : (meta.fileSizeBytes || undefined);

        const effectiveUrl =
          defaultDoc.format === 'html' && meta.url && isTrustedIiserbHtmlUrl(meta.url)
            ? meta.url
            : defaultDoc.url;

        results.push({
          ...defaultDoc,
          ...meta,
          url: effectiveUrl,
          title: meta.title?.trim() ? meta.title : defaultDoc.title,
          isCached,
          localUri: isCached ? localPath : undefined,
          fileSizeBytes: sizeBytes,
          fileSizeFormatted: this.formatBytes(sizeBytes),
        });
      }

      return results;
    } catch (e) {
      console.warn('Error reading academic docs metadata:', e);
      return DEFAULT_ACADEMIC_DOCS;
    }
  }

  /**
   * Fetches DOAA's schedule page to discover if a revised interactive HTML timetable URL was posted.
   * Returns null silently on offline/timeout/unmatched HTML so callers keep their fallback URL.
   */
  public static async resolveLatestClassTimetableUrl(): Promise<{
    url: string;
    title?: string;
  } | null> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(DOAA_SCHEDULE_PAGE_URL, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Project_S Academic App)',
        },
        signal: controller.signal,
      });
      if (!response.ok || typeof response.text !== 'function') {
        return null;
      }
      const html = await response.text();
      return extractLatestClassTimetableUrlFromScheduleHtml(html, DOAA_SCHEDULE_PAGE_URL);
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Persists a newly discovered class timetable URL (if trusted and different from the current one)
   * and deletes the stale cached HTML file so the next open/sync pulls the revised copy.
   */
  public static async applyDiscoveredClassTimetableUrl(
    discovered: { url: string; title?: string }
  ): Promise<boolean> {
    if (!isTrustedIiserbHtmlUrl(discovered.url)) return false;

    const storedJson = await AsyncStorage.getItem(STORAGE_KEY_METADATA);
    const metadataMap: Record<string, Partial<AcademicDoc>> = storedJson ? JSON.parse(storedJson) : {};
    const prevMeta = metadataMap['class_timetable'] || {};
    const prevUrl =
      prevMeta.url && isTrustedIiserbHtmlUrl(prevMeta.url)
        ? prevMeta.url
        : DOAA_CLASS_TIMETABLE_URL;

    if (prevUrl === discovered.url) {
      return false;
    }

    metadataMap['class_timetable'] = {
      ...prevMeta,
      url: discovered.url,
      fileName: discovered.url.split('/').pop() || 'class_timetable.html',
      ...(discovered.title ? { title: discovered.title } : {}),
      etag: undefined,
      lastModified: undefined,
      lastCheckedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(STORAGE_KEY_METADATA, JSON.stringify(metadataMap));
    await FileSystem.deleteAsync(this.getDocLocalPath('class_timetable'), { idempotent: true }).catch(() => {});
    return true;
  }

  /**
   * Checks HTTP headers (ETag, Last-Modified, Content-Length) via HEAD requests
   * and auto-detects revised DOAA interactive HTML timetable URLs.
   */
  public static async revalidateAllSchedules(): Promise<{
    docs: AcademicDoc[];
    updatedCount: number;
    failedCount: number;
  }> {
    const currentDocs = await this.getAcademicDocs();
    const updatedMetadataMap: Record<string, Partial<AcademicDoc>> = {};
    let updatedCount = 0;
    let failedCount = 0;
    const nowIso = new Date().toISOString();

    const discoveredTimetable = await this.resolveLatestClassTimetableUrl();

    await Promise.all(
      currentDocs.map(async (doc) => {
        if (
          doc.id === 'class_timetable' &&
          discoveredTimetable &&
          discoveredTimetable.url !== doc.url
        ) {
          if (doc.isCached) {
            updatedCount++;
            if (doc.localUri) {
              await FileSystem.deleteAsync(doc.localUri, { idempotent: true });
            }
          }
          updatedMetadataMap[doc.id] = {
            url: discoveredTimetable.url,
            fileName: discoveredTimetable.url.split('/').pop() || doc.fileName,
            ...(discoveredTimetable.title ? { title: discoveredTimetable.title } : {}),
            etag: undefined,
            lastModified: undefined,
            fileSizeBytes: undefined,
            lastCheckedAt: nowIso,
          };
          return;
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        // A failed check keeps the previous metadata, including when it was last really checked
        const markFailed = () => {
          failedCount++;
          updatedMetadataMap[doc.id] = {
            ...(doc.format === 'html' ? { url: doc.url, title: doc.title, fileName: doc.fileName } : {}),
            etag: doc.etag,
            lastModified: doc.lastModified,
            fileSizeBytes: doc.fileSizeBytes,
            lastCheckedAt: doc.lastCheckedAt,
          };
        };

        try {
          const headers: Record<string, string> = {
            'User-Agent': 'Mozilla/5.0 (Project_S Academic App)',
          };
          if (doc.etag) headers['If-None-Match'] = doc.etag;
          if (doc.lastModified) headers['If-Modified-Since'] = doc.lastModified;

          const response = await fetch(doc.url, {
            method: 'HEAD',
            headers,
            signal: controller.signal,
          });

          if (response.status === 304) {
            // Not modified
            updatedMetadataMap[doc.id] = {
              ...(doc.format === 'html' ? { url: doc.url, title: doc.title, fileName: doc.fileName } : {}),
              etag: doc.etag,
              lastModified: doc.lastModified,
              fileSizeBytes: doc.fileSizeBytes,
              lastCheckedAt: nowIso,
            };
          } else if (response.ok) {
            const newEtag = response.headers.get('etag') || undefined;
            const newLastMod = response.headers.get('last-modified') || undefined;
            const contentLength = response.headers.get('content-length');
            const newSize = contentLength ? parseInt(contentLength, 10) : undefined;

            const hasChanged = (doc.etag && newEtag && doc.etag !== newEtag) ||
                               (doc.lastModified && newLastMod && doc.lastModified !== newLastMod);

            if (hasChanged && doc.isCached) {
              updatedCount++;
              // File was updated on server, purge stale local file so next tap downloads latest
              if (doc.localUri) {
                await FileSystem.deleteAsync(doc.localUri, { idempotent: true });
              }
            }

            updatedMetadataMap[doc.id] = {
              ...(doc.format === 'html' ? { url: doc.url, title: doc.title, fileName: doc.fileName } : {}),
              etag: newEtag || doc.etag,
              lastModified: newLastMod || doc.lastModified,
              fileSizeBytes: newSize || doc.fileSizeBytes,
              lastCheckedAt: nowIso,
            };
          } else {
            markFailed();
          }
        } catch (err) {
          console.log(`Revalidation error for ${doc.id}:`, err);
          markFailed();
        } finally {
          clearTimeout(timeoutId);
        }
      })
    );

    await AsyncStorage.setItem(STORAGE_KEY_METADATA, JSON.stringify(updatedMetadataMap));
    const refreshedDocs = await this.getAcademicDocs();
    return { docs: refreshedDocs, updatedCount, failedCount };
  }

  /**
   * Downloads a document atomically to cache, deduplicating concurrent requests for the same docId
   * and using a unique temp file path to prevent ENOENT race conditions.
   */
  public static async downloadDoc(
    docId: string,
    onProgress?: (fraction: number) => void
  ): Promise<string> {
    const existing = this.inFlightDownloads.get(docId);
    if (existing) {
      return existing;
    }

    const downloadPromise = (async (): Promise<string> => {
      const docs = await this.getAcademicDocs();
      const doc = docs.find((d) => d.id === docId);
      if (!doc) throw new Error(`Document ${docId} not found in catalogue.`);

      const docsDir = this.getDocsDirectory();
      const dirInfo = await FileSystem.getInfoAsync(docsDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(docsDir, { intermediates: true });
      }

      const finalPath = this.getDocLocalPath(docId);
      const tempPath = `${finalPath}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;

      try {
        let targetUrl = doc.url;
        let result = await FileSystem.createDownloadResumable(targetUrl, tempPath, {}, (progressEvent) => {
          const total = progressEvent.totalBytesExpectedToWrite || 1;
          onProgress?.(Math.min(1, Math.max(0, progressEvent.totalBytesWritten / total)));
        }).downloadAsync();

        // If the dated timetable URL disappeared (e.g. 404 after a DOAA revision), resolve the latest URL and retry once
        if (
          docId === 'class_timetable' &&
          (!result || !result.uri || (typeof result.status === 'number' && (result.status < 200 || result.status >= 300)))
        ) {
          const discovered = await this.resolveLatestClassTimetableUrl();
          if (discovered && discovered.url !== targetUrl) {
            await this.applyDiscoveredClassTimetableUrl(discovered);
            targetUrl = discovered.url;
            result = await FileSystem.createDownloadResumable(targetUrl, tempPath, {}, (progressEvent) => {
              const total = progressEvent.totalBytesExpectedToWrite || 1;
              onProgress?.(Math.min(1, Math.max(0, progressEvent.totalBytesWritten / total)));
            }).downloadAsync();
          }
        }

        if (!result || !result.uri || (typeof result.status === 'number' && (result.status < 200 || result.status >= 300))) {
          throw new Error('Download failed to return a valid response.');
        }

        const downloadedInfo = await FileSystem.getInfoAsync(tempPath);
        if (!downloadedInfo.exists || !downloadedInfo.size || downloadedInfo.size < 512) {
          throw new Error('Downloaded document is empty or invalid.');
        }

        const isHtmlDoc = doc.format === 'html';
        if (isHtmlDoc) {
          const htmlText = await FileSystem.readAsStringAsync(tempPath);
          if (!isValidDoaaTimetableHtml(htmlText)) {
            throw new Error('Downloaded file is not a valid interactive HTML timetable.');
          }
        } else {
          const pdfHeader = await FileSystem.readAsStringAsync(tempPath, { length: 5, position: 0 });
          if (!pdfHeader.startsWith('%PDF')) {
            throw new Error('Downloaded file is not a valid PDF document.');
          }
        }

        // Atomically swap temp to final
        await FileSystem.deleteAsync(finalPath, { idempotent: true });
        await FileSystem.moveAsync({
          from: tempPath,
          to: finalPath,
        });

        // Update metadata map
        const storedJson = await AsyncStorage.getItem(STORAGE_KEY_METADATA);
        const metadataMap: Record<string, Partial<AcademicDoc>> = storedJson ? JSON.parse(storedJson) : {};
        metadataMap[docId] = {
          ...(metadataMap[docId] || {}),
          fileSizeBytes: downloadedInfo.size,
          lastCheckedAt: new Date().toISOString(),
        };
        await AsyncStorage.setItem(STORAGE_KEY_METADATA, JSON.stringify(metadataMap));

        return finalPath;
      } catch (err) {
        await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
        throw err;
      }
    })();

    this.inFlightDownloads.set(docId, downloadPromise);
    try {
      return await downloadPromise;
    } finally {
      this.inFlightDownloads.delete(docId);
    }
  }

  /**
   * Ensures an HTML schedule document is cached on disk and returns its contents for offline WebView display.
   */
  public static async loadHtmlDocContent(
    docId: string,
    onDownloadProgress?: (fraction: number) => void
  ): Promise<{ html: string; url: string }> {
    const docs = await this.getAcademicDocs();
    const doc = docs.find((d) => d.id === docId);
    if (!doc) throw new Error(`Document ${docId} not found in catalogue.`);

    const finalPath = this.getDocLocalPath(docId);
    const fileInfo = await FileSystem.getInfoAsync(finalPath);
    let targetPath = finalPath;
    if (!fileInfo.exists || fileInfo.isDirectory || (fileInfo.size ?? 0) < 512) {
      targetPath = await this.downloadDoc(docId, onDownloadProgress);
    }

    const html = await FileSystem.readAsStringAsync(targetPath);
    return { html, url: doc.url };
  }

  /**
   * Opens the document in an external Android PDF viewer using Android Intent
   */
  public static async openDoc(
    docId: string,
    onDownloadProgress?: (fraction: number) => void
  ): Promise<void> {
    const finalPath = this.getDocLocalPath(docId);
    const docsList = await this.getAcademicDocs();
    const targetDoc = docsList.find((d) => d.id === docId);
    if (targetDoc?.format === 'html') {
      await Linking.openURL(targetDoc.url);
      return;
    }

    const fileInfo = await FileSystem.getInfoAsync(finalPath);

    let targetPath = finalPath;
    if (!fileInfo.exists || fileInfo.isDirectory || (fileInfo.size ?? 0) < 512) {
      targetPath = await this.downloadDoc(docId, onDownloadProgress);
    }

    if (Platform.OS === 'android') {
      try {
        const contentUri = await FileSystem.getContentUriAsync(targetPath);
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: 'application/pdf',
        });
      } catch (intentErr) {
        console.warn('Intent launcher error, falling back to Linking:', intentErr);
        const docs = await this.getAcademicDocs();
        const doc = docs.find((d) => d.id === docId);
        if (doc?.url) {
          const openUrl = doc.url.startsWith('https://acad.iiserb.ac.in')
            ? doc.url.replace('https://acad.iiserb.ac.in', 'http://acad.iiserb.ac.in')
            : doc.url;
          await Linking.openURL(openUrl);
        }
      }
    } else {
      const docs = await this.getAcademicDocs();
      const doc = docs.find((d) => d.id === docId);
      if (doc?.url) {
        const openUrl = doc.url.startsWith('https://acad.iiserb.ac.in')
          ? doc.url.replace('https://acad.iiserb.ac.in', 'http://acad.iiserb.ac.in')
          : doc.url;
        await Linking.openURL(openUrl);
      }
    }
  }
  /**
   * Clears all downloaded academic document files from disk
   */
  public static async clearAllDocsFiles(): Promise<void> {
    try {
      const dir = this.getDocsDirectory();
      const dirInfo = await FileSystem.getInfoAsync(dir);
      if (dirInfo.exists) {
        await FileSystem.deleteAsync(dir, { idempotent: true });
      }
    } catch (e) {
      console.warn('[AcademicDocsService] Error clearing document files:', e);
    }
  }

  /**
   * Computes the total byte size of all downloaded academic documents on disk
   */
  public static async getTotalDocsStorageBytes(): Promise<number> {
    try {
      const dir = this.getDocsDirectory();
      const dirInfo = await FileSystem.getInfoAsync(dir);
      if (!dirInfo.exists) return 0;

      const files = await FileSystem.readDirectoryAsync(dir);
      let total = 0;
      for (const file of files) {
        const fileInfo = await FileSystem.getInfoAsync(`${dir}${file}`);
        if (fileInfo.exists && !fileInfo.isDirectory && fileInfo.size) {
          total += fileInfo.size;
        }
      }
      return total;
    } catch {
      return 0;
    }
  }
}
