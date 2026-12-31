import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type Svg from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import TimetableExportSvg, {
  computeExportLayout,
  ExportOrientation,
  getExportPixelDimensions,
} from '../components/TimetableExportSvg';
import {
  AttendanceData,
  CacheService,
  Course,
  DEFAULT_TIMETABLE_PALETTE,
  TimetableData,
  TimetableEntry,
  buildDefaultLunchEntries,
} from '../services/CacheService';
import {
  ADMIN_ABSENT_BUFFER,
  AttendanceBufferMode,
  calculateAttendance,
} from '../utils/AttendanceCalc';
import FreeRoomsModal from './FreeRoomsModal';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');


const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_FULL_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const PRESET_START_TIMES = [
  { label: '8:00', mins: 8 * 60 },
  { label: '9:00', mins: 9 * 60 },
  { label: '10:00', mins: 10 * 60 },
  { label: '11:00', mins: 11 * 60 },
  { label: '12:00', mins: 12 * 60 },
  { label: '1:00 PM', mins: 13 * 60 },
  { label: '2:00 PM', mins: 14 * 60 },
  { label: '3:00 PM', mins: 15 * 60 },
  { label: '4:00 PM', mins: 16 * 60 },
  { label: '5:00 PM', mins: 17 * 60 },
  { label: '6:00 PM', mins: 18 * 60 },
];

interface TimetableScreenProps {
  timetableData: TimetableData | null;
  attendanceData: AttendanceData | null;
  bufferMode?: AttendanceBufferMode;
  courses: Course[];
  onTimetableChange: (updated: TimetableData) => void;
  onRefresh: () => Promise<TimetableData | void>;
  onBack: () => void;
}

function formatTime12h(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${period}`;
}

function formatTimeRange(startMinutes: number, endMinutes: number): string {
  const sH24 = Math.floor(startMinutes / 60);
  const eH24 = Math.floor(endMinutes / 60);
  const sPeriod = sH24 >= 12 ? 'PM' : 'AM';
  const ePeriod = eH24 >= 12 ? 'PM' : 'AM';
  const sH12 = sH24 % 12 === 0 ? 12 : sH24 % 12;
  const eH12 = eH24 % 12 === 0 ? 12 : eH24 % 12;
  const sStr = `${sH12}:${(startMinutes % 60).toString().padStart(2, '0')}`;
  const eStr = `${eH12}:${(endMinutes % 60).toString().padStart(2, '0')} ${ePeriod}`;
  return sPeriod === ePeriod ? `${sStr} – ${eStr}` : `${sStr} ${sPeriod} – ${eStr}`;
}

function getTodayDayIndex(): number {
  const jsDay = new Date().getDay(); // 0=Sun, 1=Mon .. 6=Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

function getCurrentMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function sortEntries(entries: TimetableEntry[]): TimetableEntry[] {
  return [...entries].sort(
    (a, b) =>
      a.dayIndex - b.dayIndex ||
      a.startMinutes - b.startMinutes ||
      a.courseCode.localeCompare(b.courseCode)
  );
}

export default function TimetableScreen({
  timetableData,
  attendanceData,
  bufferMode = 'true',
  courses,
  onTimetableChange,
  onRefresh,
  onBack,
}: TimetableScreenProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const todayIndex = getTodayDayIndex();

  const [selectedDay, setSelectedDay] = useState<number>(() =>
    todayIndex <= 4 ? todayIndex : 0
  );
  const [editMode, setEditMode] = useState(false);
  const [pressedAction, setPressedAction] = useState<'reset' | 'edit' | 'export' | 'rooms' | 'add' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMinutes, setNowMinutes] = useState(getCurrentMinutes);

  // Image Export Preview state
  const [exportVisible, setExportVisible] = useState(false);
  const [exportOrientation, setExportOrientation] = useState<ExportOrientation>('horizontal');
  const [exportBusy, setExportBusy] = useState<'save' | 'share' | null>(null);
  const exportSvgRef = useRef<Svg | null>(null);
  const [freeRoomsVisible, setFreeRoomsVisible] = useState(false);

  // Add / Edit Modal state
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [formType, setFormType] = useState<'class' | 'break' | 'custom'>('class');
  const [formCode, setFormCode] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formRoom, setFormRoom] = useState('');
  const [formDays, setFormDays] = useState<number[]>([0]);
  const [formStartMins, setFormStartMins] = useState(9 * 60);
  const [formEndMins, setFormEndMins] = useState(9 * 60 + 55);
  const [formColor, setFormColor] = useState(DEFAULT_TIMETABLE_PALETTE[0]);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  // Keep "Now" indicator accurate while screen is open
  useEffect(() => {
    const interval = setInterval(() => {
      setNowMinutes(getCurrentMinutes());
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  // Auto-fetch once on first open if no timetable cache exists yet
  useEffect(() => {
    if (!timetableData) {
      handleSyncFromPortal(false);
    }
  }, []);

  const handleSyncFromPortal = async (showError = true) => {
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (e: any) {
      if (showError) {
        Alert.alert(
          'Campus Network Notice',
          e?.message || 'Unable to fetch timetable from Shiksha right now.'
        );
      }
    } finally {
      setRefreshing(false);
    }
  };

  // Map attendance stats by uppercase courseCode for quick lookup
  const attendanceMap = useMemo(() => {
    const map: Record<
      string,
      { percentage: number; isAbove: boolean; value: number; totalClasses: number }
    > = {};
    if (!attendanceData?.items) return map;
    const bufferCredits = bufferMode === 'admin' ? ADMIN_ABSENT_BUFFER : 0;
    for (const item of attendanceData.items) {
      const code = item.courseCode.trim().toUpperCase();
      const calc = calculateAttendance(
        item.present,
        item.totalClasses,
        bufferCredits
      );
      map[code] = {
        percentage: calc.percentage,
        isAbove: calc.isAbove,
        value: calc.value,
        totalClasses: item.totalClasses,
      };
    }
    return map;
  }, [attendanceData, bufferMode]);

  const allEntries = timetableData?.entries || [];

  // Show Mon–Fri by default; include Sat/Sun only if entries exist on them or in Edit mode
  const visibleDays = useMemo(() => {
    const hasSat = editMode || allEntries.some((e) => e.dayIndex === 5);
    const hasSun = editMode || allEntries.some((e) => e.dayIndex === 6);
    const days = [0, 1, 2, 3, 4];
    if (hasSat) days.push(5);
    if (hasSun) days.push(6);
    return days;
  }, [allEntries, editMode]);

  useEffect(() => {
    if (!visibleDays.includes(selectedDay)) {
      setSelectedDay(0);
    }
  }, [visibleDays, selectedDay]);

  const dayEntries = useMemo(
    () =>
      sortEntries(allEntries.filter((e) => e.dayIndex === selectedDay)),
    [allEntries, selectedDay]
  );

  // Unslotted courses from Shiksha that aren't scheduled yet
  const unscheduledCourses = useMemo(() => {
    const scheduledCodes = new Set(
      allEntries.map((e) => e.courseCode.trim().toUpperCase())
    );
    return (timetableData?.unslottedCourses || []).filter(
      (u) => !scheduledCodes.has(u.courseCode.trim().toUpperCase())
    );
  }, [allEntries, timetableData?.unslottedCourses]);

  const persistEntries = async (nextEntries: TimetableEntry[], hasCustomEdits = true) => {
    const sorted = sortEntries(nextEntries);
    const base: TimetableData = timetableData || {
      semester: '',
      fetchedAt: new Date().toISOString(),
      baselineSignature: '',
      baselineEntries: buildDefaultLunchEntries(),
      entries: sorted,
      unslottedCourses: [],
      hasCustomEdits,
    };
    const updated: TimetableData = {
      ...base,
      entries: sorted,
      hasCustomEdits,
    };
    await CacheService.cacheTimetableData(updated);
    onTimetableChange(updated);
  };

  const handleReset = () => {
    Alert.alert(
      'Reset Timetable',
      'Restore your timetable to Shiksha defaults (including the 1:00 – 2:00 PM Lunch Break)?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            if (timetableData && timetableData.baselineEntries.length > 0) {
              await persistEntries(timetableData.baselineEntries, false);
              setEditMode(false);
            } else {
              await handleSyncFromPortal(true);
              setEditMode(false);
            }
          },
        },
      ]
    );
  };

  const openAddModal = (prefill?: {
    type?: 'class' | 'break' | 'custom';
    courseCode?: string;
    courseTitle?: string;
    startMinutes?: number;
    endMinutes?: number;
    color?: string;
  }) => {
    setEditingEntry(null);
    const type = prefill?.type || 'class';
    setFormType(type);
    setFormCode(prefill?.courseCode || (type === 'break' ? 'LUNCH' : ''));
    setFormTitle(prefill?.courseTitle || (type === 'break' ? 'Lunch Break' : ''));
    setFormRoom('');
    setFormDays([selectedDay]);
    setFormStartMins(prefill?.startMinutes ?? (type === 'break' ? 13 * 60 : 14 * 60));
    setFormEndMins(prefill?.endMinutes ?? (type === 'break' ? 14 * 60 : 14 * 60 + 55));
    setFormColor(
      prefill?.color ||
        (type === 'break'
          ? theme.colors.warning
          : DEFAULT_TIMETABLE_PALETTE[
              allEntries.length % DEFAULT_TIMETABLE_PALETTE.length
            ])
    );
    showEditorModal();
  };

  const openEditModal = (entry: TimetableEntry) => {
    setEditingEntry(entry);
    setFormType(entry.type);
    setFormCode(entry.courseCode === 'LUNCH' && entry.type === 'break' ? '' : entry.courseCode);
    setFormTitle(entry.courseTitle);
    setFormRoom(entry.room || '');
    setFormDays([entry.dayIndex]);
    setFormStartMins(entry.startMinutes);
    setFormEndMins(entry.endMinutes);
    setFormColor(entry.color || DEFAULT_TIMETABLE_PALETTE[0]);
    showEditorModal();
  };

  const showEditorModal = () => {
    setEditorVisible(true);
    backdropAnim.setValue(0);
    slideAnim.setValue(SCREEN_HEIGHT);
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        damping: 28,
        stiffness: 260,
        mass: 0.8,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const dismissEditorModal = () => {
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: SCREEN_HEIGHT,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setEditorVisible(false);
    });
  };

  const handleSaveSlot = async () => {
    const cleanTitle = formTitle.trim() || (formType === 'break' ? 'Lunch Break' : '');
    const cleanCode =
      formType === 'break'
        ? 'LUNCH'
        : formCode.trim().toUpperCase() || cleanTitle.slice(0, 8).toUpperCase();

    if (!cleanTitle) {
      Alert.alert('Missing Title', 'Please enter a course name or title.');
      return;
    }
    if (formEndMins <= formStartMins) {
      Alert.alert('Invalid Time', 'End time must be after start time.');
      return;
    }
    if (formDays.length === 0) {
      Alert.alert('Select Day', 'Please pick at least one day.');
      return;
    }

    if (editingEntry) {
      const updated = allEntries.map((item) =>
        item.id === editingEntry.id
          ? {
              ...item,
              dayIndex: formDays[0],
              startMinutes: formStartMins,
              endMinutes: formEndMins,
              courseCode: cleanCode,
              courseTitle: cleanTitle,
              room: formRoom.trim() || undefined,
              type: formType,
              color: formColor,
              source: 'user' as const,
            }
          : item
      );
      await persistEntries(updated, true);
      setSelectedDay(formDays[0]);
    } else {
      const stamp = Date.now();
      const newItems: TimetableEntry[] = formDays.map((dayIdx, idx) => ({
        id: `user_${stamp}_${dayIdx}_${idx}`,
        dayIndex: dayIdx,
        startMinutes: formStartMins,
        endMinutes: formEndMins,
        courseCode: cleanCode,
        courseTitle: cleanTitle,
        room: formRoom.trim() || undefined,
        type: formType,
        color: formColor,
        source: 'user',
      }));
      await persistEntries([...allEntries, ...newItems], true);
      if (!formDays.includes(selectedDay)) {
        setSelectedDay(formDays[0]);
      }
    }
    dismissEditorModal();
  };

  const handleDeleteEntry = async (entry: TimetableEntry) => {
    const next = allEntries.filter((e) => e.id !== entry.id);
    await persistEntries(next, true);
    if (editorVisible) dismissEditorModal();
  };

  const toggleFormDay = (dayIdx: number) => {
    if (editingEntry) {
      setFormDays([dayIdx]);
      return;
    }
    setFormDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx]
    );
  };

  const adjustTime = (which: 'start' | 'end', delta: number) => {
    if (which === 'start') {
      const nextStart = Math.max(6 * 60, Math.min(22 * 60, formStartMins + delta));
      const duration = Math.max(15, formEndMins - formStartMins);
      setFormStartMins(nextStart);
      setFormEndMins(Math.min(23 * 60 + 30, nextStart + duration));
    } else {
      const nextEnd = Math.max(formStartMins + 15, Math.min(23 * 60 + 30, formEndMins + delta));
      setFormEndMins(nextEnd);
    }
  };

  const exportLayout = useMemo(
    () => computeExportLayout(allEntries, exportOrientation),
    [allEntries, exportOrientation]
  );
  const { width: exportPixelWidth, height: exportPixelHeight } = useMemo(
    () => getExportPixelDimensions(exportLayout.svgWidth, exportLayout.svgHeight),
    [exportLayout.svgWidth, exportLayout.svgHeight]
  );

  const rasterizeTimetablePng = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const svg = exportSvgRef.current;
      if (!svg) {
        reject(new Error('Timetable preview is still rendering.'));
        return;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out rendering timetable image.'));
        }
      }, 5000);

      svg.toDataURL(
        (base64) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (!base64) {
            reject(new Error('Generated image data was empty.'));
            return;
          }
          resolve(base64);
        },
        {
          width: exportPixelWidth,
          height: exportPixelHeight,
        }
      );
    });

  const handleExport = () => {
    if (allEntries.length === 0) {
      Alert.alert('Nothing to Export', 'Your timetable has no entries to export yet.');
      return;
    }
    setExportVisible(true);
  };

  const handleShareImage = async () => {
    if (exportBusy) return;
    setExportBusy('share');
    try {
      const base64 = await rasterizeTimetablePng();
      const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!baseDir) {
        throw new Error('Local storage directory is unavailable.');
      }
      const fileUri = `${baseDir}ProjectS_Timetable_${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const available = await Sharing.isAvailableAsync();
      if (!available) {
        throw new Error('Native sharing is unavailable on this device.');
      }
      await Sharing.shareAsync(fileUri, {
        mimeType: 'image/png',
        dialogTitle: 'Share Timetable',
        UTI: 'public.png',
      });
    } catch (e: any) {
      Alert.alert('Share Failed', e?.message || 'Unable to share timetable image.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleSaveImageToDevice = async () => {
    if (exportBusy) return;
    setExportBusy('save');
    try {
      const base64 = await rasterizeTimetablePng();
      if (Platform.OS === 'android') {
        const initialUri =
          FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Pictures');
        const perm =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(
            initialUri
          );
        if (!perm.granted) {
          return;
        }
        const semSlug = (timetableData?.semester || 'Weekly')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .replace(/_+/g, '_');
        const fileName = `ProjectS_Timetable_${semSlug}_${exportOrientation}`;
        const createdUri =
          await FileSystem.StorageAccessFramework.createFileAsync(
            perm.directoryUri,
            fileName,
            'image/png'
          );
        await FileSystem.writeAsStringAsync(createdUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        Alert.alert(
          'Timetable Saved',
          `Saved "${fileName}.png" to the selected folder.`
        );
      } else {
        const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
        if (!baseDir) throw new Error('Storage unavailable.');
        const fileUri = `${baseDir}ProjectS_Timetable_${Date.now()}.png`;
        await FileSystem.writeAsStringAsync(fileUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await Sharing.shareAsync(fileUri, {
          mimeType: 'image/png',
          dialogTitle: 'Save Timetable Image',
          UTI: 'public.png',
        });
      }
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Unable to save timetable image.');
    } finally {
      setExportBusy(null);
    }
  };

  const isViewingToday = selectedDay === todayIndex;

  return (
    <View style={styles.container}>
      {/* Centered Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backButton, styles.headerLeftBtn]}
          onPress={onBack}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Timetable
          </Text>
          {!!timetableData?.semester && (
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {timetableData.semester} Semester
            </Text>
          )}
        </View>
      </View>

      {/* Action Buttons Row Below Heading */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.actionPill, pressedAction === 'rooms' && styles.actionPillActive]}
          onPress={() => setFreeRoomsVisible(true)}
          onPressIn={() => setPressedAction('rooms')}
          onPressOut={() => setPressedAction(null)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Check free rooms"
        >
          <Ionicons
            name="business-outline"
            size={15}
            color={pressedAction === 'rooms' ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
          />
          <Text
            style={[
              styles.actionPillText,
              pressedAction === 'rooms' && styles.actionPillTextActive,
            ]}
          >
            Rooms
          </Text>
        </TouchableOpacity>

        <View style={styles.circleActionsGroup}>
          <TouchableOpacity
            style={[styles.circleActionBtn, pressedAction === 'reset' && styles.actionPillActive]}
            onPress={handleReset}
            onPressIn={() => setPressedAction('reset')}
            onPressOut={() => setPressedAction(null)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Reset timetable"
          >
            <Ionicons
              name="arrow-undo-outline"
              size={17}
              color={pressedAction === 'reset' ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.circleActionBtn,
              (editMode || pressedAction === 'edit') && styles.actionPillActive,
            ]}
            onPress={() => setEditMode((prev) => !prev)}
            onPressIn={() => setPressedAction('edit')}
            onPressOut={() => setPressedAction(null)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={editMode ? 'Done editing' : 'Edit timetable'}
          >
            <Ionicons
              name={editMode ? 'checkmark' : 'create-outline'}
              size={17}
              color={editMode || pressedAction === 'edit' ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.circleActionBtn, pressedAction === 'export' && styles.actionPillActive]}
            onPress={handleExport}
            onPressIn={() => setPressedAction('export')}
            onPressOut={() => setPressedAction(null)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Share timetable"
          >
            <Ionicons
              name="share-social-outline"
              size={17}
              color={pressedAction === 'export' ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Week Day Strip */}
      <View style={styles.dayStripContainer}>
        {visibleDays.map((dayIdx) => {
          const isSelected = selectedDay === dayIdx;
          const isToday = todayIndex === dayIdx;
          const hasClasses = allEntries.some(
            (e) => e.dayIndex === dayIdx && e.type !== 'break'
          );
          return (
            <TouchableOpacity
              key={dayIdx}
              style={[styles.dayPill, isSelected && styles.dayPillSelected]}
              onPress={() => setSelectedDay(dayIdx)}
              activeOpacity={0.75}
            >
              <Text style={[styles.dayPillText, isSelected && styles.dayPillTextSelected]}>
                {DAY_LABELS[dayIdx]}
              </Text>
              <View
                style={[
                  styles.dayDot,
                  isToday
                    ? { backgroundColor: isSelected ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.primary }
                    : hasClasses
                    ? {
                        backgroundColor: isSelected ? withAlpha(theme.isDark ? theme.colors.textDark : theme.colors.onPrimary, 0.35) : theme.colors.borderGlass,
                      }
                    : { backgroundColor: 'transparent' },
                ]}
              />
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Add Button at Top Just Below Day Strip When in Edit Mode */}
      {editMode && (
        <TouchableOpacity
          style={[
            styles.addSlotBtn,
            (editorVisible || pressedAction === 'add') && styles.actionPillActive,
          ]}
          onPress={() => openAddModal()}
          onPressIn={() => setPressedAction('add')}
          onPressOut={() => setPressedAction(null)}
          activeOpacity={0.85}
        >
          <Ionicons
            name="add-circle-outline"
            size={19}
            color={editorVisible || pressedAction === 'add' ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
          />
          <Text
            style={[
              styles.addSlotBtnText,
              (editorVisible || pressedAction === 'add') && styles.actionPillTextActive,
            ]}
          >
            Add Class / Lab / Break
          </Text>
        </TouchableOpacity>
      )}

      {/* Static Unslotted Courses Hint in Edit Mode */}
      {editMode && unscheduledCourses.length > 0 && (
        <View style={styles.unslottedBanner}>
          <Text style={styles.unslottedBannerTitle}>
            Unslotted courses from Shiksha (tap to schedule):
          </Text>
          <View style={styles.unslottedChipsRow}>
            {unscheduledCourses.map((u) => (
              <TouchableOpacity
                key={u.courseCode}
                style={styles.unslottedChip}
                onPress={() =>
                  openAddModal({
                    type: 'class',
                    courseCode: u.courseCode,
                    courseTitle: u.courseTitle,
                    startMinutes: 14 * 60,
                    endMinutes: 17 * 60,
                  })
                }
                activeOpacity={0.75}
              >
                <Ionicons name="add" size={14} color={theme.colors.primary} />
                <Text style={styles.unslottedChipText} numberOfLines={1}>
                  {u.courseCode} · {u.courseTitle}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* Selected Day Header */}
      <View style={styles.daySubheader}>
        <Text style={styles.dayFullTitle}>
          {DAY_FULL_NAMES[selectedDay]}
          {isViewingToday ? ' · Today' : ''}
        </Text>
        <Text style={styles.dayCountText}>
          {dayEntries.filter((e) => e.type !== 'break').length}{' '}
          {dayEntries.filter((e) => e.type !== 'break').length === 1 ? 'class' : 'classes'}
        </Text>
      </View>

      {/* Timeline Content */}
      <ScrollView
        style={styles.timelineScroll}
        contentContainerStyle={[
          styles.timelineContent,
          { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom + 16 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => handleSyncFromPortal(true)}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.surface}
          />
        }
      >
        {refreshing && allEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.emptyTitle}>Fetching My Time Table</Text>
            <Text style={styles.emptySubtitle}>
              Syncing your weekly slots from Shiksha...
            </Text>
          </View>
        ) : dayEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="sunny-outline" size={38} color={theme.colors.mint} />
            <Text style={styles.emptyTitle}>No Classes Scheduled</Text>
            <Text style={styles.emptySubtitle}>
              {editMode
                ? `Tap "Add Slot" below to schedule a class, lab, or break on ${DAY_FULL_NAMES[selectedDay]}.`
                : `Pull down to refresh from Shiksha, or tap Edit to add labs & custom slots.`}
            </Text>
          </View>
        ) : (
          dayEntries.map((entry, idx) => {
            const accent = entry.color || theme.colors.primary;
            const isPast = isViewingToday && nowMinutes >= entry.endMinutes;
            const isOngoing =
              isViewingToday &&
              nowMinutes >= entry.startMinutes &&
              nowMinutes < entry.endMinutes;
            const isLast = idx === dayEntries.length - 1;
            const att =
              entry.type !== 'break'
                ? attendanceMap[entry.courseCode.trim().toUpperCase()]
                : undefined;

            return (
              <View key={entry.id} style={styles.timelineRow}>
                {/* Left Time Column */}
                <View style={styles.timeCol}>
                  <Text
                    style={[
                      styles.timeStartText,
                      isOngoing && { color: accent, fontWeight: '700' },
                    ]}
                  >
                    {formatTime12h(entry.startMinutes)}
                  </Text>
                  <Text style={styles.timeEndText}>
                    {formatTime12h(entry.endMinutes)}
                  </Text>
                </View>

                {/* Center Axis Node & Rail */}
                <View style={styles.axisCol}>
                  <View
                    style={[
                      styles.axisLineTop,
                      idx === 0 && { backgroundColor: 'transparent' },
                    ]}
                  />
                  {isPast ? (
                    <View style={[styles.nodeCompleted, { borderColor: accent, backgroundColor: `${accent}26` }]}>
                      <Ionicons name="checkmark" size={11} color={accent} />
                    </View>
                  ) : isOngoing ? (
                    <View style={[styles.nodeOngoingOuter, { borderColor: accent }]}>
                      <View style={[styles.nodeOngoingInner, { backgroundColor: accent }]} />
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.nodeUpcoming,
                        {
                          borderColor:
                            entry.type === 'break'
                              ? withAlpha(theme.colors.warning, 0.5)
                              : accent,
                        },
                      ]}
                    />
                  )}
                  <View
                    style={[
                      styles.axisLineBottom,
                      isLast && { backgroundColor: 'transparent' },
                    ]}
                  />
                </View>

                {/* Right Card */}
                <View style={styles.cardCol}>
                  {isOngoing && (
                    <View style={styles.nowLineRow}>
                      <View style={[styles.nowLineBar, { backgroundColor: accent }]} />
                      <Text style={[styles.nowLabel, { color: accent }]}>NOW</Text>
                    </View>
                  )}

                  {entry.type === 'break' ? (
                    <TouchableOpacity
                      style={[styles.breakCard, editMode && styles.cardEditable]}
                      activeOpacity={editMode ? 0.75 : 1}
                      onPress={editMode ? () => openEditModal(entry) : undefined}
                    >
                      <View style={styles.breakLeft}>
                        <Ionicons
                          name="restaurant-outline"
                          size={15}
                          color={theme.colors.warning}
                          style={{ marginRight: 8 }}
                        />
                        <Text style={styles.breakTitle} numberOfLines={1} ellipsizeMode="tail">
                          {entry.courseTitle}
                        </Text>
                      </View>
                      {editMode ? (
                        <View style={styles.editIconActions}>
                          <TouchableOpacity
                            onPress={() => openEditModal(entry)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Ionicons name="pencil" size={15} color={theme.colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleDeleteEntry(entry)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Ionicons name="trash-outline" size={15} color={theme.colors.error} />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={styles.breakTimeText}>
                          {formatTimeRange(entry.startMinutes, entry.endMinutes)}
                        </Text>
                      )}
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.classCard,
                        isOngoing && { borderColor: `${accent}66` },
                        isPast && { opacity: 0.72 },
                      ]}
                      activeOpacity={editMode ? 0.75 : 1}
                      onPress={editMode ? () => openEditModal(entry) : undefined}
                    >
                      {/* Colored vertical rail matching reference image 1 */}
                      <View style={[styles.cardAccentRail, { backgroundColor: accent }]} />

                      <View style={styles.cardBody}>
                        <View style={styles.cardTopRow}>
                          <View
                            style={[
                              styles.codeBadge,
                              { backgroundColor: `${accent}22` },
                            ]}
                          >
                            <Text style={[styles.codeBadgeText, { color: accent }]}>
                              {entry.courseCode}
                            </Text>
                          </View>

                          {/* Practical Extra (1): Attendance % & Safe Skip Pill */}
                          {att && (
                            <View
                              style={[
                                styles.attPill,
                                {
                                  backgroundColor: att.isAbove
                                    ? withAlpha(theme.colors.success, 0.14)
                                    : withAlpha(theme.colors.error, 0.16),
                                  borderColor: att.isAbove
                                    ? withAlpha(theme.colors.success, 0.32)
                                    : theme.colors.errorBorder,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.attPillText,
                                  {
                                    color: att.isAbove
                                      ? theme.colors.success
                                      : theme.colors.error,
                                  },
                                ]}
                              >
                                {att.totalClasses === 0
                                  ? 'No classes'
                                  : att.isAbove
                                  ? `${att.percentage.toFixed(0)}% · +${att.value} safe`
                                  : `${att.percentage.toFixed(0)}% · need ${att.value}`}
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text style={styles.courseTitleText} numberOfLines={2}>
                          {entry.courseTitle}
                        </Text>

                        <View style={styles.cardMetaRow}>
                          <View style={styles.metaLeft}>
                            {!!entry.room && (
                              <View style={styles.venueMetaItem}>
                                <Ionicons
                                  name="location-outline"
                                  size={13}
                                  color={theme.colors.textSecondary}
                                />
                                <Text
                                  style={[styles.metaText, styles.venueMetaText]}
                                  numberOfLines={1}
                                  ellipsizeMode="tail"
                                >
                                  {entry.room}
                                </Text>
                              </View>
                            )}
                            <View style={styles.timeMetaItem}>
                              <Ionicons
                                name="time-outline"
                                size={13}
                                color={theme.colors.textSecondary}
                              />
                              <Text style={styles.metaText} numberOfLines={1}>
                                {formatTimeRange(entry.startMinutes, entry.endMinutes)}
                              </Text>
                            </View>
                          </View>

                          {editMode && (
                            <View style={styles.editIconActions}>
                              <TouchableOpacity
                                onPress={() => openEditModal(entry)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <Ionicons name="pencil" size={16} color={theme.colors.primary} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => handleDeleteEntry(entry)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <Ionicons name="trash-outline" size={16} color={theme.colors.error} />
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Add / Edit Slot Bottom Sheet Modal */}
      {editorVisible && (
        <Modal
          visible={editorVisible}
          animationType="none"
          transparent={true}
          onRequestClose={dismissEditorModal}
          statusBarTranslucent={true}
          navigationBarTranslucent={true}
        >
          <View style={styles.modalOverlay}>
            <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
              <TouchableOpacity
                style={{ flex: 1 }}
                activeOpacity={1}
                onPress={dismissEditorModal}
              />
            </Animated.View>

            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={{ width: '100%' }}
            >
              <Animated.View
                style={[
                  styles.modalContainer,
                  {
                    paddingBottom: Math.max(16, insets.bottom + 10),
                    transform: [{ translateY: slideAnim }],
                  },
                ]}
              >
              <View style={styles.sheetHandle} />

              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editingEntry ? 'Edit Time Slot' : 'Add Time Slot'}
                </Text>
                <TouchableOpacity onPress={dismissEditorModal} style={styles.modalCloseBtn}>
                  <Ionicons name="close" size={18} color={theme.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={{ maxHeight: SCREEN_HEIGHT * 0.65 }}
              >
                {/* Slot Type Switcher */}
                <View style={styles.typeRow}>
                  {(
                    [
                      { key: 'class', label: 'Class / Lab' },
                      { key: 'break', label: 'Lunch Break' },
                      { key: 'custom', label: 'Custom' },
                    ] as const
                  ).map((t) => (
                    <TouchableOpacity
                      key={t.key}
                      style={[styles.typeChip, formType === t.key && styles.typeChipActive]}
                      onPress={() => {
                        setFormType(t.key);
                        if (t.key === 'break') {
                          setFormCode('LUNCH');
                          if (!formTitle || formTitle === '') setFormTitle('Lunch Break');
                          setFormColor(theme.colors.warning);
                        } else if (formCode === 'LUNCH') {
                          setFormCode('');
                          if (formTitle === 'Lunch Break') setFormTitle('');
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.typeChipText,
                          formType === t.key && styles.typeChipTextActive,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Quick Pick Course Chips when Adding */}
                {!editingEntry && formType === 'class' && courses.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.fieldLabel}>Quick Pick Registered Course</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {courses.map((c) => (
                          <TouchableOpacity
                            key={c.courseCode}
                            style={[
                              styles.quickCourseChip,
                              formCode === c.courseCode && styles.quickCourseChipActive,
                            ]}
                            onPress={() => {
                              setFormCode(c.courseCode);
                              setFormTitle(c.courseTitle);
                            }}
                          >
                            <Text style={styles.quickCourseChipText}>{c.courseCode}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                )}

                {formType !== 'break' && (
                  <View style={styles.twoColInputs}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Course Code</Text>
                      <TextInput
                        style={styles.textInput}
                        placeholder="e.g. DSE325"
                        placeholderTextColor={theme.colors.textSecondary}
                        value={formCode}
                        onChangeText={setFormCode}
                        autoCapitalize="characters"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Room</Text>
                      <TextInput
                        style={styles.textInput}
                        placeholder="e.g. L5 / Lab"
                        placeholderTextColor={theme.colors.textSecondary}
                        value={formRoom}
                        onChangeText={setFormRoom}
                      />
                    </View>
                  </View>
                )}

                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.fieldLabel}>Title</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder={formType === 'break' ? 'Lunch Break' : 'e.g. Algorithm & DS Lab'}
                    placeholderTextColor={theme.colors.textSecondary}
                    value={formTitle}
                    onChangeText={setFormTitle}
                  />
                </View>

                {/* Day Picker */}
                <Text style={styles.fieldLabel}>
                  {editingEntry ? 'Day' : 'Days (tap to multi-select)'}
                </Text>
                <View style={styles.modalDaysRow}>
                  {DAY_LABELS.map((label, idx) => {
                    const active = formDays.includes(idx);
                    return (
                      <TouchableOpacity
                        key={label}
                        style={[styles.modalDayChip, active && styles.modalDayChipActive]}
                        onPress={() => toggleFormDay(idx)}
                      >
                        <Text
                          style={[
                            styles.modalDayChipText,
                            active && styles.modalDayChipTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Time Steppers */}
                <View style={styles.timeSteppersRow}>
                  <View style={styles.timeStepperBox}>
                    <Text style={styles.fieldLabel}>Start Time</Text>
                    <View style={styles.stepperControl}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => adjustTime('start', -15)}
                      >
                        <Text style={styles.stepperBtnText}>−15m</Text>
                      </TouchableOpacity>
                      <Text style={styles.stepperValueText}>{formatTime12h(formStartMins)}</Text>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => adjustTime('start', 15)}
                      >
                        <Text style={styles.stepperBtnText}>+15m</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.timeStepperBox}>
                    <Text style={styles.fieldLabel}>End Time</Text>
                    <View style={styles.stepperControl}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => adjustTime('end', -15)}
                      >
                        <Text style={styles.stepperBtnText}>−15m</Text>
                      </TouchableOpacity>
                      <Text style={styles.stepperValueText}>{formatTime12h(formEndMins)}</Text>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => adjustTime('end', 15)}
                      >
                        <Text style={styles.stepperBtnText}>+15m</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>

                {/* Quick Start Time Chips */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 14 }}
                >
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {PRESET_START_TIMES.map((preset) => (
                      <TouchableOpacity
                        key={preset.mins}
                        style={[
                          styles.presetChip,
                          formStartMins === preset.mins && styles.presetChipActive,
                        ]}
                        onPress={() => {
                          setFormStartMins(preset.mins);
                          setFormEndMins(
                            preset.mins + (formType === 'break' ? 60 : 55)
                          );
                        }}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            formStartMins === preset.mins && styles.presetChipTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>

                {/* Accent Color Swatches */}
                {formType !== 'break' && (
                  <View style={{ marginBottom: 16 }}>
                    <Text style={styles.fieldLabel}>Color</Text>
                    <View style={styles.swatchRow}>
                      {DEFAULT_TIMETABLE_PALETTE.map((c) => (
                        <TouchableOpacity
                          key={c}
                          style={[
                            styles.swatch,
                            { backgroundColor: c },
                            formColor === c && styles.swatchActive,
                          ]}
                          onPress={() => setFormColor(c)}
                        />
                      ))}
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Save / Delete Footer */}
              <View style={styles.modalFooter}>
                {editingEntry && (
                  <TouchableOpacity
                    style={styles.modalDeleteBtn}
                    onPress={() => handleDeleteEntry(editingEntry)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.modalSaveBtn}
                  onPress={handleSaveSlot}
                  activeOpacity={0.85}
                >
                  <Text style={styles.modalSaveBtnText}>
                    {editingEntry ? 'Save Changes' : 'Add to Timetable'}
                  </Text>
                </TouchableOpacity>
              </View>
              </Animated.View>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      )}

      {/* Horizontal Image Export Preview Modal */}
      {exportVisible && (
        <Modal
          visible={exportVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          navigationBarTranslucent
          onRequestClose={() => {
            if (!exportBusy) setExportVisible(false);
          }}
        >
          <View style={styles.exportModalOverlay}>
            <TouchableOpacity
              style={styles.backdrop}
              activeOpacity={1}
              onPress={() => {
                if (!exportBusy) setExportVisible(false);
              }}
            />
            <View
              style={[
                styles.exportCard,
                { marginBottom: Math.max(insets.bottom, 12) },
              ]}
            >
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Export Timetable Image</Text>
                  <Text style={styles.exportSubtitle}>
                    {`${exportOrientation === 'horizontal' ? 'Horizontal' : 'Vertical'} PNG  •  ${exportPixelWidth}×${exportPixelHeight}px`}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    if (!exportBusy) setExportVisible(false);
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <View style={styles.exportToggleRow}>
                {(['horizontal', 'vertical'] as const).map((mode) => {
                  const active = exportOrientation === mode;
                  return (
                    <TouchableOpacity
                      key={mode}
                      style={[
                        styles.exportTogglePill,
                        active && styles.exportTogglePillActive,
                      ]}
                      onPress={() => !exportBusy && setExportOrientation(mode)}
                      disabled={!!exportBusy}
                      activeOpacity={0.85}
                    >
                      <Ionicons
                        name="phone-portrait-outline"
                        size={15}
                        color={active ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
                        style={
                          mode === 'horizontal'
                            ? { transform: [{ rotate: '-90deg' }], marginRight: 2 }
                            : undefined
                        }
                      />
                      <Text
                        style={[
                          styles.exportToggleText,
                          active && styles.exportToggleTextActive,
                        ]}
                      >
                        {mode === 'horizontal' ? 'Horizontal' : 'Vertical'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {(() => {
                const maxPreviewW = Math.max(220, SCREEN_WIDTH - 64);
                const maxPreviewH = Math.round(SCREEN_HEIGHT * 0.48);
                const aspect = exportLayout.svgWidth / exportLayout.svgHeight;
                let previewW = maxPreviewW;
                let previewH = Math.round(previewW / aspect);
                if (previewH > maxPreviewH) {
                  previewH = maxPreviewH;
                  previewW = Math.round(previewH * aspect);
                }
                return (
                  <View style={styles.exportPreviewFrame}>
                    <TimetableExportSvg
                      key={exportOrientation}
                      ref={exportSvgRef}
                      entries={allEntries}
                      orientation={exportOrientation}
                      width={previewW}
                      height={previewH}
                    />
                  </View>
                );
              })()}

              <View style={styles.exportActionsRow}>
                <TouchableOpacity
                  style={styles.exportSecondaryBtn}
                  onPress={handleShareImage}
                  disabled={!!exportBusy}
                  activeOpacity={0.85}
                >
                  {exportBusy === 'share' ? (
                    <ActivityIndicator size="small" color={theme.colors.textPrimary} />
                  ) : (
                    <>
                      <Ionicons
                        name="share-outline"
                        size={17}
                        color={theme.colors.textPrimary}
                      />
                      <Text style={styles.exportSecondaryBtnText}>Share</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.exportPrimaryBtn}
                  onPress={handleSaveImageToDevice}
                  disabled={!!exportBusy}
                  activeOpacity={0.85}
                >
                  {exportBusy === 'save' ? (
                    <ActivityIndicator size="small" color={theme.isDark ? theme.colors.textDark : theme.colors.onPrimary} />
                  ) : (
                    <>
                      <Ionicons
                        name="download-outline"
                        size={17}
                        color={theme.isDark ? theme.colors.textDark : theme.colors.onPrimary}
                      />
                      <Text style={styles.exportPrimaryBtnText}>Save PNG</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      <FreeRoomsModal
        visible={freeRoomsVisible}
        onClose={() => setFreeRoomsVisible(false)}
      />
    </View>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 58,
  },
  headerLeftBtn: {
    position: 'absolute',
    left: 16,
    zIndex: 2,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: Theme.radii.icon,
    backgroundColor: Theme.colors.surfaceGlass,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 56,
  },
  headerSpacer: {
    width: 38,
    height: 38,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    letterSpacing: 0.2,
  },
  headerSubtitle: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Theme.spacing.padding,
    gap: 8,
    marginBottom: 12,
  },
  circleActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleActionBtn: {
    width: 38,
    height: 38,
    borderRadius: Theme.radii.icon,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  actionPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  actionPillActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  actionPillTextActive: {
    color: Theme.isDark ? Theme.colors.textDark : Theme.colors.onPrimary,
    fontWeight: '700',
  },
  dayStripContainer: {
    flexDirection: 'row',
    paddingHorizontal: Theme.spacing.padding,
    gap: 8,
    marginBottom: 14,
  },
  dayPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  dayPillSelected: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  dayPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  dayPillTextSelected: {
    color: Theme.isDark ? Theme.colors.textDark : Theme.colors.onPrimary,
    fontWeight: '700',
  },
  dayDot: {
    width: 5,
    height: 5,
    borderRadius: Theme.radii.xs,
    marginTop: 5,
  },
  daySubheader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Theme.spacing.padding,
    marginBottom: 10,
  },
  dayFullTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    letterSpacing: 0.2,
  },
  dayCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  timelineScroll: {
    flex: 1,
  },
  timelineContent: {
    paddingHorizontal: Theme.spacing.padding,
    paddingTop: 4,
  },
  unslottedBanner: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.1),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.28),
    borderRadius: Theme.radii.widget,
    padding: 12,
    marginHorizontal: Theme.spacing.padding,
    marginBottom: 12,
  },
  unslottedBannerTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.lavender,
    marginBottom: 8,
  },
  unslottedChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  unslottedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.4),
    borderRadius: Theme.radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  unslottedChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  timeCol: {
    width: 62,
    paddingTop: 12,
    alignItems: 'flex-end',
    paddingRight: 8,
  },
  timeStartText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  timeEndText: {
    fontSize: 10,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  axisCol: {
    width: 22,
    alignItems: 'center',
  },
  axisLineTop: {
    width: 2,
    height: 14,
    backgroundColor: Theme.colors.surfaceGlassStrong,
  },
  axisLineBottom: {
    width: 2,
    flex: 1,
    minHeight: 16,
    backgroundColor: Theme.colors.surfaceGlassStrong,
  },
  nodeCompleted: {
    width: 18,
    height: 18,
    borderRadius: Theme.radii.md,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nodeOngoingOuter: {
    width: 18,
    height: 18,
    borderRadius: Theme.radii.md,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Theme.colors.primarySoft,
  },
  nodeOngoingInner: {
    width: 8,
    height: 8,
    borderRadius: Theme.radii.xs,
  },
  nodeUpcoming: {
    width: 12,
    height: 12,
    borderRadius: Theme.radii.sm,
    borderWidth: 2,
    backgroundColor: Theme.colors.canvas,
    marginVertical: 3,
  },
  cardCol: {
    flex: 1,
    paddingLeft: 8,
    paddingBottom: 12,
  },
  nowLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  nowLineBar: {
    flex: 1,
    height: 2,
    borderRadius: Theme.radii.xs,
  },
  nowLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  classCard: {
    flexDirection: 'row',
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    overflow: 'hidden',
  },
  cardAccentRail: {
    width: 4,
  },
  cardBody: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  codeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Theme.radii.sm,
  },
  codeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  attPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Theme.radii.pill,
    borderWidth: 1,
  },
  attPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  courseTitleText: {
    fontSize: 15,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginBottom: 8,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
  },
  venueMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 115,
    minWidth: 0,
  },
  venueMetaText: {
    flexShrink: 1,
  },
  timeMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  metaText: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    fontWeight: '500',
  },
  breakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: withAlpha(Theme.colors.warning, 0.08),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.warning, 0.22),
    borderRadius: Theme.radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cardEditable: {
    borderStyle: 'dashed',
  },
  breakLeft: {
    flex: 1,
    minWidth: 0,
    marginRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  breakTitle: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.warningSoft,
  },
  breakTimeText: {
    flexShrink: 0,
    fontSize: 11,
    color: withAlpha(Theme.colors.warningSoft, 0.75),
    fontWeight: '600',
  },
  editIconActions: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  emptyCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
    marginTop: 8,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginTop: 12,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  addSlotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: Theme.spacing.padding,
    marginBottom: 12,
    paddingVertical: 11,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  addSlotBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Theme.colors.overlay,
  },
  modalContainer: {
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: Theme.radii.card,
    borderTopRightRadius: Theme.radii.card,
    paddingHorizontal: Theme.spacing.padding,
    paddingTop: 10,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: Theme.colors.border,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: Theme.radii.xs,
    backgroundColor: Theme.colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  modalCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  typeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  typeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
  },
  typeChipActive: {
    backgroundColor: Theme.colors.primaryMuted,
    borderColor: Theme.colors.primary,
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  typeChipTextActive: {
    color: Theme.colors.primary,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
    marginBottom: 6,
  },
  quickCourseChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  quickCourseChipActive: {
    backgroundColor: Theme.colors.primaryMuted,
    borderColor: Theme.colors.primary,
  },
  quickCourseChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  twoColInputs: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  textInput: {
    backgroundColor: Theme.colors.scrimSoft,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radii.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Theme.colors.textPrimary,
  },
  modalDaysRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
  },
  modalDayChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Theme.radii.md,
    alignItems: 'center',
    backgroundColor: Theme.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  modalDayChipActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  modalDayChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  modalDayChipTextActive: {
    color: Theme.isDark ? Theme.colors.textDark : Theme.colors.onPrimary,
    fontWeight: '700',
  },
  timeSteppersRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  timeStepperBox: {
    flex: 1,
  },
  stepperControl: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.colors.scrimSoft,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radii.lg,
    padding: 4,
  },
  stepperBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: Theme.radii.md,
    backgroundColor: Theme.colors.border,
  },
  stepperBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  stepperValueText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  presetChipActive: {
    backgroundColor: Theme.colors.primaryMuted,
    borderColor: Theme.colors.primary,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  presetChipTextActive: {
    color: Theme.colors.primary,
    fontWeight: '700',
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
  },
  swatchActive: {
    borderWidth: 2.5,
    borderColor: Theme.colors.textPrimary,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalDeleteBtn: {
    width: 46,
    height: 46,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.error, 0.14),
    borderWidth: 1,
    borderColor: Theme.colors.errorBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSaveBtn: {
    flex: 1,
    height: 46,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSaveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.onPrimary,
  },
  exportModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  exportCard: {
    width: '100%',
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.cardLg,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  exportSubtitle: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  exportToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  exportTogglePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  exportTogglePillActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  exportToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  exportToggleTextActive: {
    color: Theme.isDark ? Theme.colors.textDark : Theme.colors.onPrimary,
    fontWeight: '700',
  },
  exportPreviewFrame: {
    borderRadius: Theme.radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Theme.colors.surfaceGlassStrong,
    backgroundColor: Theme.colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  exportActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  exportSecondaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.border,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  exportSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  exportPrimaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  exportPrimaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.isDark ? Theme.colors.textDark : Theme.colors.onPrimary,
  },
});
