import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import {
  DOAA_DAY_CODES,
  DoaaCourseCatalogData,
  DoaaCourseEntry,
  DoaaDayCode,
  RoomAvailabilityData,
  RoomDayEntry,
  mergeRoomSlotBlocks,
} from '../utils/doaaTimetableParser';
import { DoaaTimetableService } from '../services/DoaaTimetableService';

export type ScheduleExplorerTab = 'classes' | 'rooms';
type OpenDropdown =
  | 'dept'
  | 'level'
  | 'kind'
  | 'day'
  | 'cohort'
  | 'roomDay'
  | 'roomHour'
  | 'roomBuilding'
  | 'roomStatus'
  | null;

interface FreeRoomsModalProps {
  visible: boolean;
  initialTab?: ScheduleExplorerTab;
  onClose: () => void;
}

const DAY_LABELS: Record<DoaaDayCode, string> = {
  MON: 'Mon',
  TUE: 'Tue',
  WED: 'Wed',
  THU: 'Thu',
  FRI: 'Fri',
};

const DAY_FULL_LABELS: Record<DoaaDayCode, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
};

const KIND_LABELS: Record<'all' | 'lecture' | 'lab', string> = {
  all: 'Lectures & labs',
  lecture: 'Lectures only',
  lab: 'Labs only',
};

const HOUR_CELL_WIDTH = 34;
const MERGED_CELL_WIDTH = 60;
const HOUR_CELL_GAP = 6;

function getInitialDay(): DoaaDayCode {
  const jsDay = new Date().getDay();
  if (jsDay >= 1 && jsDay <= 5) {
    return DOAA_DAY_CODES[jsDay - 1];
  }
  return 'MON';
}

function getInitialHour(hours: number[]): number | null {
  const currentHour = new Date().getHours();
  if (hours.includes(currentHour)) {
    return currentHour;
  }
  return null;
}

function formatHourShort(hour: number): string {
  return `${hour.toString().padStart(2, '0')}:00`;
}

export default function FreeRoomsModal({
  visible,
  initialTab = 'rooms',
  onClose,
}: FreeRoomsModalProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<ScheduleExplorerTab>(initialTab);

  // Shared data state
  const [roomData, setRoomData] = useState<RoomAvailabilityData | null>(null);
  const [catalogData, setCatalogData] = useState<DoaaCourseCatalogData | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Free Rooms filters
  const [selectedDay, setSelectedDay] = useState<DoaaDayCode>(getInitialDay);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<string>('ALL');
  const [onlyFreeAtHour, setOnlyFreeAtHour] = useState(true);
  const [roomQuery, setRoomQuery] = useState('');
  const [inspectedCell, setInspectedCell] = useState<string | null>(null);

  // All Classes filters (dropdown-backed)
  const [classQuery, setClassQuery] = useState('');
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [selectedKind, setSelectedKind] = useState<'all' | 'lecture' | 'lab'>('all');
  const [selectedClassDay, setSelectedClassDay] = useState<DoaaDayCode | 'ALL'>('ALL');
  const [selectedCohort, setSelectedCohort] = useState<string>('ALL');
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);
  const [cohortSearch, setCohortSearch] = useState('');

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
    } else {
      setOpenDropdown(null);
    }
  }, [visible, initialTab]);

  const loadAllData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const { rooms, catalog } = await DoaaTimetableService.loadAllData({ forceRefresh });

      if (!rooms && !catalog) {
        setErrorMsg('No timetable data found in the DOAA HTML page.');
      } else {
        if (rooms) {
          setRoomData(rooms);
          setSelectedHour((prev) => (prev !== null ? prev : getInitialHour(rooms.hours)));
        }
        if (catalog) {
          setCatalogData(catalog);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load DOAA timetable data. Check your connection.');
      if (forceRefresh) {
        Alert.alert(
          'Refresh Failed',
          err?.message || 'Could not reach the DOAA timetable server.'
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (visible && !roomData && !catalogData && !loading) {
      loadAllData(false);
    }
  }, [visible, roomData, catalogData, loading, loadAllData]);

  // Free Rooms computed list
  const hours = roomData?.hours ?? [8, 9, 10, 11, 12, 14, 15, 16, 17, 18];
  const buildings = useMemo(() => ['ALL', ...(roomData?.buildings ?? [])], [roomData?.buildings]);

  const filteredRooms = useMemo<RoomDayEntry[]>(() => {
    const dayRooms = roomData?.days?.[selectedDay] ?? [];
    const normQuery = roomQuery.trim().toLowerCase();

    return dayRooms.filter((r) => {
      if (selectedBuilding !== 'ALL' && r.building !== selectedBuilding) return false;
      if (onlyFreeAtHour) {
        if (selectedHour !== null) {
          if (r.slots[selectedHour]?.busy) return false;
        } else if (!hours.some((h) => !r.slots[h]?.busy)) {
          return false;
        }
      }
      if (normQuery) {
        const roomMatches = r.room.toLowerCase().includes(normQuery);
        const buildingMatches = r.building.toLowerCase().includes(normQuery);
        const courseMatches = Object.values(r.slots).some(
          (s) => s.course && s.course.toLowerCase().includes(normQuery)
        );
        if (!roomMatches && !buildingMatches && !courseMatches) return false;
      }
      return true;
    });
  }, [roomData, selectedDay, selectedBuilding, selectedHour, onlyFreeAtHour, roomQuery]);

  // All Classes computed list
  const toggleMulti = (list: string[], value: string): string[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const hasActiveClassFilters =
    classQuery.trim().length > 0 ||
    selectedDepts.length > 0 ||
    selectedLevels.length > 0 ||
    selectedKind !== 'all' ||
    selectedClassDay !== 'ALL' ||
    selectedCohort !== 'ALL';

  const clearClassFilters = () => {
    setClassQuery('');
    setSelectedDepts([]);
    setSelectedLevels([]);
    setSelectedKind('all');
    setSelectedClassDay('ALL');
    setSelectedCohort('ALL');
  };

  const filteredCourses = useMemo<DoaaCourseEntry[]>(() => {
    const all = catalogData?.courses ?? [];
    const normQuery = classQuery.trim().toLowerCase();

    return all.filter((c) => {
      if (selectedDepts.length > 0 && !selectedDepts.includes(c.dept)) return false;
      if (
        selectedLevels.length > 0 &&
        !selectedLevels.some((lv) => c.levels.includes(lv))
      ) {
        return false;
      }
      if (selectedKind !== 'all' && c.kind !== selectedKind) return false;
      if (selectedClassDay !== 'ALL' && !c.days.includes(selectedClassDay)) return false;
      if (selectedCohort !== 'ALL' && !c.cohorts.includes(selectedCohort)) return false;
      if (normQuery) {
        const hay = `${c.code} ${c.courseCode} ${c.title} ${c.room} ${c.instructor} ${c.cohorts.join(' ')}`.toLowerCase();
        if (!hay.includes(normQuery)) return false;
      }
      return true;
    });
  }, [
    catalogData,
    classQuery,
    selectedDepts,
    selectedLevels,
    selectedKind,
    selectedClassDay,
    selectedCohort,
  ]);

  const deptDropdownLabel = useMemo(() => {
    if (selectedDepts.length === 0) return 'Department';
    if (selectedDepts.length === 1) {
      return catalogData?.departments.find((d) => d.value === selectedDepts[0])?.shortLabel || '1 dept';
    }
    return `Dept (${selectedDepts.length})`;
  }, [selectedDepts, catalogData?.departments]);

  const levelDropdownLabel = useMemo(() => {
    if (selectedLevels.length === 0) return 'Level';
    if (selectedLevels.length === 1) return `${selectedLevels[0]} level`;
    return `Level (${selectedLevels.length})`;
  }, [selectedLevels]);

  const kindDropdownLabel =
    selectedKind === 'all' ? 'Type' : selectedKind === 'lecture' ? 'Lectures' : 'Labs';

  const dayDropdownLabel =
    selectedClassDay === 'ALL' ? 'Day' : DAY_LABELS[selectedClassDay];

  const cohortDropdownLabel =
    selectedCohort === 'ALL' ? 'Batch' : selectedCohort;

  const filteredCohorts = useMemo(() => {
    const all = catalogData?.cohorts ?? [];
    const q = cohortSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) => c.toLowerCase().includes(q));
  }, [catalogData?.cohorts, cohortSearch]);

  const semesterLabel = catalogData?.semester || roomData?.semester || '';

  const renderRoomCard = ({ item }: { item: RoomDayEntry }) => {
    const activeSlot = selectedHour !== null ? item.slots[selectedHour] : undefined;
    const isFreeNow = activeSlot ? !activeSlot.busy : undefined;
    const blocks = mergeRoomSlotBlocks(hours, item.slots);
    const activeBlock =
      selectedHour !== null ? blocks.find((b) => b.hours.includes(selectedHour)) : undefined;

    return (
      <View style={styles.card}>
        <View style={styles.roomHeader}>
          <View style={styles.roomTitleCol}>
            <Text style={styles.roomName}>{item.room}</Text>
            <View style={styles.metaRow}>
              {!!item.building && (
                <View style={styles.buildingBadge}>
                  <Text style={styles.buildingBadgeText}>{item.building}</Text>
                </View>
              )}
              {item.seats > 0 && (
                <Text style={styles.seatsText}>
                  <Ionicons name="people-outline" size={12} color={theme.colors.textSecondary} />{' '}
                  {item.seats} seats
                </Text>
              )}
            </View>
          </View>

          {selectedHour !== null && isFreeNow !== undefined && (
            <View style={[styles.statusPill, isFreeNow ? styles.statusFree : styles.statusBusy]}>
              <Text
                style={[styles.statusPillText, isFreeNow ? styles.statusFreeText : styles.statusBusyText]}
                numberOfLines={1}
              >
                {isFreeNow
                  ? activeBlock
                    ? `Free · ${formatHourShort(activeBlock.startHour)} - ${formatHourShort(activeBlock.endHour)}`
                    : `Free · ${formatHourShort(selectedHour)}`
                  : activeSlot?.course || 'Busy'}
              </Text>
            </View>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.stripRow}
        >
          {(onlyFreeAtHour ? blocks.filter((b) => !b.busy) : blocks).map((block) => {
            const isSelected = selectedHour !== null && block.hours.includes(selectedHour);
            const durationHrs = block.endHour - block.startHour;
            const cellLabel =
              durationHrs > 1 ? `${block.startHour} - ${block.endHour}` : `${block.startHour}`;
            const rangeLabel = `${formatHourShort(block.startHour)} - ${formatHourShort(block.endHour)}`;
            const cellWidth = durationHrs > 1 ? MERGED_CELL_WIDTH : HOUR_CELL_WIDTH;
            return (
              <TouchableOpacity
                key={`${block.startHour}-${block.endHour}`}
                activeOpacity={0.75}
                onPress={() => {
                  if (selectedHour === null || !block.hours.includes(selectedHour)) {
                    setSelectedHour(block.startHour);
                  }
                  setInspectedCell(
                    block.busy
                      ? `${item.room} · ${rangeLabel}: ${block.course || 'Busy'}`
                      : `${item.room} · ${rangeLabel}: Free${durationHrs > 1 ? ` (${durationHrs}h)` : ''}`
                  );
                }}
                style={[
                  styles.hourCell,
                  { width: cellWidth },
                  block.busy ? styles.hourCellBusy : styles.hourCellFree,
                  isSelected && styles.hourCellSelected,
                ]}
              >
                <Text
                  style={[
                    styles.hourCellText,
                    block.busy ? styles.hourCellTextBusy : styles.hourCellTextFree,
                  ]}
                  numberOfLines={1}
                >
                  {cellLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  const renderCourseCard = ({ item }: { item: DoaaCourseEntry }) => {
    const isLab = item.kind === 'lab';
    return (
      <View style={styles.card}>
        <View style={styles.courseTopRow}>
          <View style={styles.courseCodeWrap}>
            <Text style={styles.courseCode}>{item.courseCode}</Text>
            {!!item.batchLabel && (
              <View style={styles.batchBadge}>
                <Text style={styles.batchBadgeText}>{item.batchLabel}</Text>
              </View>
            )}
          </View>
          <View style={[styles.kindPill, isLab ? styles.kindLab : styles.kindLecture]}>
            <Text style={[styles.kindPillText, isLab ? styles.kindLabText : styles.kindLectureText]}>
              {isLab ? 'Lab' : 'Lecture'}
            </Text>
          </View>
        </View>

        <Text style={styles.courseTitle}>{item.title}</Text>

        {!!item.timing && (
          <View style={styles.courseDetailRow}>
            <Ionicons name="time-outline" size={14} color={theme.colors.lavender} />
            <Text style={styles.courseDetailText}>{item.timing}</Text>
          </View>
        )}

        <View style={styles.courseMetaGrid}>
          {!!item.room && (
            <View style={styles.courseMetaChip}>
              <Ionicons name="location-outline" size={13} color={theme.colors.mint} />
              <Text style={styles.courseMetaText}>{item.room}</Text>
            </View>
          )}
          {!!item.instructor && (
            <View style={styles.courseMetaChip}>
              <Ionicons name="person-outline" size={13} color={theme.colors.pink} />
              <Text style={styles.courseMetaText} numberOfLines={1}>
                {item.instructor}
              </Text>
            </View>
          )}
        </View>

        {item.cohorts.length > 0 && (
          <View style={styles.cohortTagsRow}>
            {item.cohorts.slice(0, 4).map((cohort) => (
              <View key={cohort} style={styles.cohortTag}>
                <Text style={styles.cohortTagText}>{cohort}</Text>
              </View>
            ))}
            {item.cohorts.length > 4 && (
              <Text style={styles.moreCohortsText}>+{item.cohorts.length - 4}</Text>
            )}
          </View>
        )}
      </View>
    );
  };

  const renderDropdownTrigger = (
    key: Exclude<OpenDropdown, null>,
    label: string,
    isActive: boolean
  ) => (
    <TouchableOpacity
      key={key}
      style={[styles.dropdownTrigger, isActive && styles.dropdownTriggerActive]}
      onPress={() => {
        setCohortSearch('');
        setOpenDropdown(key);
      }}
      activeOpacity={0.75}
    >
      <Text
        style={[styles.dropdownTriggerText, isActive && styles.dropdownTriggerTextActive]}
        numberOfLines={1}
      >
        {label}
      </Text>
      <Ionicons
        name="chevron-down"
        size={14}
        color={isActive ? theme.colors.lavender : theme.colors.textSecondary}
      />
    </TouchableOpacity>
  );

  const roomDayDropdownLabel = DAY_LABELS[selectedDay];
  const roomHourDropdownLabel =
    selectedHour === null ? 'Time' : formatHourShort(selectedHour);
  const roomBuildingDropdownLabel =
    selectedBuilding === 'ALL' ? 'Building' : selectedBuilding;
  const roomStatusDropdownLabel = onlyFreeAtHour ? 'Free only' : 'All rooms';

  const hasActiveRoomFilters =
    roomQuery.trim().length > 0 ||
    selectedBuilding !== 'ALL' ||
    selectedHour !== null ||
    !onlyFreeAtHour;

  const clearRoomFilters = () => {
    setRoomQuery('');
    setSelectedBuilding('ALL');
    setSelectedHour(null);
    setOnlyFreeAtHour(true);
    setInspectedCell(null);
  };

  const renderRoomsControls = () => (
    <View style={styles.classFiltersBlock}>
      {/* Search */}
      <View style={styles.searchWrapInline}>
        <Ionicons name="search" size={16} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search room or course (e.g. LHC-L4, BIO204)..."
          placeholderTextColor={theme.colors.textSecondary}
          value={roomQuery}
          onChangeText={setRoomQuery}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        {roomQuery.length > 0 && (
          <TouchableOpacity onPress={() => setRoomQuery('')}>
            <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Compact Dropdown Triggers */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dropdownRow}
      >
        {renderDropdownTrigger('roomDay', roomDayDropdownLabel, true)}
        {renderDropdownTrigger('roomHour', roomHourDropdownLabel, selectedHour !== null)}
        {renderDropdownTrigger('roomBuilding', roomBuildingDropdownLabel, selectedBuilding !== 'ALL')}
        {renderDropdownTrigger('roomStatus', roomStatusDropdownLabel, onlyFreeAtHour)}
      </ScrollView>

      {/* Results count + Clear */}
      <View style={styles.summaryRow}>
        <Text style={[styles.countText, styles.summaryCountText]} numberOfLines={1}>
          {filteredRooms.length} room{filteredRooms.length === 1 ? '' : 's'} shown ·{' '}
          {onlyFreeAtHour ? 'Free slots only' : 'Green = Free'}
        </Text>
        {hasActiveRoomFilters && (
          <TouchableOpacity style={styles.clearBtn} onPress={clearRoomFilters}>
            <Ionicons name="close" size={13} color={theme.colors.pink} />
            <Text style={styles.clearBtnText}>Clear filters</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderClassesControls = () => (
    <View style={styles.classFiltersBlock}>
      {/* Search */}
      <View style={styles.searchWrapInline}>
        <Ionicons name="search" size={16} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search code, title, instructor, room..."
          placeholderTextColor={theme.colors.textSecondary}
          value={classQuery}
          onChangeText={setClassQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {classQuery.length > 0 && (
          <TouchableOpacity onPress={() => setClassQuery('')}>
            <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Compact Dropdown Triggers */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dropdownRow}
      >
        {renderDropdownTrigger('dept', deptDropdownLabel, selectedDepts.length > 0)}
        {renderDropdownTrigger('level', levelDropdownLabel, selectedLevels.length > 0)}
        {renderDropdownTrigger('kind', kindDropdownLabel, selectedKind !== 'all')}
        {renderDropdownTrigger('day', dayDropdownLabel, selectedClassDay !== 'ALL')}
        {renderDropdownTrigger('cohort', cohortDropdownLabel, selectedCohort !== 'ALL')}
      </ScrollView>

      {/* Results count + Clear */}
      <View style={styles.summaryRow}>
        <Text style={[styles.countText, styles.summaryCountText]} numberOfLines={1}>
          {filteredCourses.length} of {catalogData?.courses.length ?? 0} classes
        </Text>
        {hasActiveClassFilters && (
          <TouchableOpacity style={styles.clearBtn} onPress={clearClassFilters}>
            <Ionicons name="close" size={13} color={theme.colors.pink} />
            <Text style={styles.clearBtnText}>Clear filters</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderDropdownModalContent = () => {
    if (!openDropdown) return null;

    let title = '';
    let isMulti = false;
    let body: React.ReactNode = null;
    let onClearSelection: (() => void) | undefined;

    if (openDropdown === 'dept') {
      title = 'Department';
      isMulti = true;
      onClearSelection = () => setSelectedDepts([]);
      body = (
        <ScrollView style={styles.dropdownScroll} showsVerticalScrollIndicator={false}>
          <TouchableOpacity
            style={styles.dropdownOption}
            onPress={() => setSelectedDepts([])}
          >
            <Ionicons
              name={selectedDepts.length === 0 ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={selectedDepts.length === 0 ? theme.colors.primary : theme.colors.textSecondary}
            />
            <Text style={styles.dropdownOptionText}>All departments</Text>
          </TouchableOpacity>
          {(catalogData?.departments ?? []).map((dept) => {
            const checked = selectedDepts.includes(dept.value);
            return (
              <TouchableOpacity
                key={dept.value}
                style={styles.dropdownOption}
                onPress={() => setSelectedDepts((prev) => toggleMulti(prev, dept.value))}
              >
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={checked ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{dept.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      );
    } else if (openDropdown === 'level') {
      title = 'Course level';
      isMulti = true;
      onClearSelection = () => setSelectedLevels([]);
      body = (
        <ScrollView style={styles.dropdownScroll} showsVerticalScrollIndicator={false}>
          <TouchableOpacity
            style={styles.dropdownOption}
            onPress={() => setSelectedLevels([])}
          >
            <Ionicons
              name={selectedLevels.length === 0 ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={selectedLevels.length === 0 ? theme.colors.primary : theme.colors.textSecondary}
            />
            <Text style={styles.dropdownOptionText}>All levels</Text>
          </TouchableOpacity>
          {(catalogData?.levels ?? []).map((lv) => {
            const checked = selectedLevels.includes(lv.value);
            return (
              <TouchableOpacity
                key={lv.value}
                style={styles.dropdownOption}
                onPress={() => setSelectedLevels((prev) => toggleMulti(prev, lv.value))}
              >
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={checked ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{lv.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      );
    } else if (openDropdown === 'kind') {
      title = 'Class type';
      body = (
        <View style={styles.dropdownScroll}>
          {(['all', 'lecture', 'lab'] as const).map((kind) => {
            const active = selectedKind === kind;
            return (
              <TouchableOpacity
                key={kind}
                style={styles.dropdownOption}
                onPress={() => {
                  setSelectedKind(kind);
                  setOpenDropdown(null);
                }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{KIND_LABELS[kind]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
    } else if (openDropdown === 'day') {
      title = 'Day';
      body = (
        <View style={styles.dropdownScroll}>
          <TouchableOpacity
            style={styles.dropdownOption}
            onPress={() => {
              setSelectedClassDay('ALL');
              setOpenDropdown(null);
            }}
          >
            <Ionicons
              name={selectedClassDay === 'ALL' ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={selectedClassDay === 'ALL' ? theme.colors.primary : theme.colors.textSecondary}
            />
            <Text style={styles.dropdownOptionText}>All days</Text>
          </TouchableOpacity>
          {DOAA_DAY_CODES.map((day) => {
            const active = selectedClassDay === day;
            return (
              <TouchableOpacity
                key={day}
                style={styles.dropdownOption}
                onPress={() => {
                  setSelectedClassDay(day);
                  setOpenDropdown(null);
                }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{DAY_FULL_LABELS[day]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
    } else if (openDropdown === 'cohort') {
      title = 'Batch / Cohort';
      body = (
        <>
          <View style={styles.dropdownSearchWrap}>
            <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
            <TextInput
              style={styles.searchInput}
              placeholder="Filter batches..."
              placeholderTextColor={theme.colors.textSecondary}
              value={cohortSearch}
              onChangeText={setCohortSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <ScrollView style={styles.dropdownScroll} showsVerticalScrollIndicator={false}>
            <TouchableOpacity
              style={styles.dropdownOption}
              onPress={() => {
                setSelectedCohort('ALL');
                setOpenDropdown(null);
              }}
            >
              <Ionicons
                name={selectedCohort === 'ALL' ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selectedCohort === 'ALL' ? theme.colors.primary : theme.colors.textSecondary}
              />
              <Text style={styles.dropdownOptionText}>All batches</Text>
            </TouchableOpacity>
            {filteredCohorts.map((cohort) => {
              const active = selectedCohort === cohort;
              return (
                <TouchableOpacity
                  key={cohort}
                  style={styles.dropdownOption}
                  onPress={() => {
                    setSelectedCohort(cohort);
                    setOpenDropdown(null);
                  }}
                >
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={active ? theme.colors.primary : theme.colors.textSecondary}
                  />
                  <Text style={styles.dropdownOptionText}>{cohort}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </>
      );
    } else if (openDropdown === 'roomDay') {
      title = 'Day';
      body = (
        <View style={styles.dropdownScroll}>
          {DOAA_DAY_CODES.map((day) => {
            const active = selectedDay === day;
            return (
              <TouchableOpacity
                key={day}
                style={styles.dropdownOption}
                onPress={() => {
                  setSelectedDay(day);
                  setInspectedCell(null);
                  setOpenDropdown(null);
                }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{DAY_FULL_LABELS[day]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
    } else if (openDropdown === 'roomHour') {
      title = 'Time slot';
      body = (
        <ScrollView style={styles.dropdownScroll} showsVerticalScrollIndicator={false}>
          <TouchableOpacity
            style={styles.dropdownOption}
            onPress={() => {
              setSelectedHour(null);
              setOpenDropdown(null);
            }}
          >
            <Ionicons
              name={selectedHour === null ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={selectedHour === null ? theme.colors.primary : theme.colors.textSecondary}
            />
            <Text style={styles.dropdownOptionText}>Any time</Text>
          </TouchableOpacity>
          {hours.map((hour) => {
            const active = selectedHour === hour;
            return (
              <TouchableOpacity
                key={hour}
                style={styles.dropdownOption}
                onPress={() => {
                  setSelectedHour(hour);
                  setOpenDropdown(null);
                }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{formatHourShort(hour)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      );
    } else if (openDropdown === 'roomBuilding') {
      title = 'Building';
      body = (
        <ScrollView style={styles.dropdownScroll} showsVerticalScrollIndicator={false}>
          {buildings.map((building) => {
            const active = selectedBuilding === building;
            return (
              <TouchableOpacity
                key={building}
                style={styles.dropdownOption}
                onPress={() => {
                  setSelectedBuilding(building);
                  setOpenDropdown(null);
                }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>
                  {building === 'ALL' ? 'All buildings' : building}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      );
    } else if (openDropdown === 'roomStatus') {
      title = 'Availability';
      body = (
        <View style={styles.dropdownScroll}>
          {[
            { value: true, label: 'Free only' },
            { value: false, label: 'All rooms (free & busy)' },
          ].map((opt) => {
            const active = onlyFreeAtHour === opt.value;
            return (
              <TouchableOpacity
                key={String(opt.value)}
                style={styles.dropdownOption}
                onPress={() => {
                  setOnlyFreeAtHour(opt.value);
                  setOpenDropdown(null);
                }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={styles.dropdownOptionText}>{opt.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
    }

    return (
      <Modal
        visible={true}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setOpenDropdown(null)}
      >
        <View style={styles.dropdownOverlay}>
          <Pressable style={styles.dropdownBackdrop} onPress={() => setOpenDropdown(null)} />
          <View
            style={[
              styles.dropdownSheet,
              { paddingBottom: Math.max(16, insets.bottom + 8) },
            ]}
          >
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownTitle}>{title}</Text>
              <TouchableOpacity
                onPress={() => setOpenDropdown(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {body}
            {isMulti && (
              <View style={styles.dropdownFooter}>
                <TouchableOpacity
                  style={styles.dropdownClearBtn}
                  onPress={onClearSelection}
                >
                  <Text style={styles.dropdownClearBtnText}>Reset</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.dropdownDoneBtn}
                  onPress={() => setOpenDropdown(null)}
                >
                  <Text style={styles.dropdownDoneBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent={false}
    >
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={24} color={theme.colors.textPrimary} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>
              {activeTab === 'classes' ? 'Find Classes' : 'Room Availability'}
            </Text>
            {!!semesterLabel && (
              <Text style={styles.headerSubtitle}>{semesterLabel} · DOAA Live</Text>
            )}
          </View>

          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => loadAllData(true)}
            disabled={refreshing}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons name="refresh" size={21} color={theme.colors.primary} />
            )}
          </TouchableOpacity>
        </View>

        {/* Mode Switcher */}
        <View style={styles.modeSwitcher}>
          <TouchableOpacity
            style={[styles.modeTab, activeTab === 'classes' && styles.modeTabActive]}
            onPress={() => setActiveTab('classes')}
          >
            <Ionicons
              name="search-outline"
              size={15}
              color={activeTab === 'classes' ? theme.colors.textPrimary : theme.colors.textSecondary}
            />
            <Text style={[styles.modeTabText, activeTab === 'classes' && styles.modeTabTextActive]}>
              All Classes
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeTab, activeTab === 'rooms' && styles.modeTabActive]}
            onPress={() => setActiveTab('rooms')}
          >
            <Ionicons
              name="business-outline"
              size={15}
              color={activeTab === 'rooms' ? theme.colors.textPrimary : theme.colors.textSecondary}
            />
            <Text style={[styles.modeTabText, activeTab === 'rooms' && styles.modeTabTextActive]}>
              Free Rooms
            </Text>
          </TouchableOpacity>
        </View>

        {loading && !roomData && !catalogData ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.centerText}>Loading DOAA timetable...</Text>
          </View>
        ) : errorMsg && !roomData && !catalogData ? (
          <View style={styles.centerBox}>
            <Ionicons name="cloud-offline-outline" size={40} color={theme.colors.textSecondary} />
            <Text style={styles.centerText}>{errorMsg}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadAllData(true)}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : activeTab === 'classes' ? (
          <>
            {renderClassesControls()}
            <FlatList
              data={filteredCourses}
              keyExtractor={(item) => item.id}
              renderItem={renderCourseCard}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: Math.max(24, insets.bottom + 16) },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => loadAllData(true)}
                  tintColor={theme.colors.primary}
                  colors={[theme.colors.primary]}
                  progressBackgroundColor={theme.colors.surface}
                />
              }
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.centerText}>No classes match these filters.</Text>
                </View>
              }
            />
          </>
        ) : (
          <>
            {renderRoomsControls()}

            {!!inspectedCell && (
              <View style={styles.inspectBanner}>
                <Ionicons name="information-circle-outline" size={15} color={theme.colors.lavender} />
                <Text style={styles.inspectBannerText} numberOfLines={1}>
                  {inspectedCell}
                </Text>
              </View>
            )}

            <FlatList
              data={filteredRooms}
              keyExtractor={(item) => `${selectedDay}_${item.room}`}
              renderItem={renderRoomCard}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: Math.max(24, insets.bottom + 16) },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => loadAllData(true)}
                  tintColor={theme.colors.primary}
                  colors={[theme.colors.primary]}
                  progressBackgroundColor={theme.colors.surface}
                />
              }
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.centerText}>No rooms match these filters.</Text>
                </View>
              }
            />
          </>
        )}

        {renderDropdownModalContent()}
      </View>
    </Modal>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: Theme.radii.icon,
    backgroundColor: Theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  modeSwitcher: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    padding: 4,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
  },
  modeTabActive: {
    backgroundColor: Theme.colors.primary,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  modeTabTextActive: {
    color: Theme.colors.onPrimary,
  },
  classFiltersBlock: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 8,
  },
  searchWrapInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: Theme.radii.widget,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  dropdownRow: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 4,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    maxWidth: 170,
  },
  dropdownTriggerActive: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.18),
    borderColor: Theme.colors.primary,
  },
  dropdownTriggerText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
    flexShrink: 1,
  },
  dropdownTriggerTextActive: {
    color: Theme.colors.lavender,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 28,
    gap: 8,
  },
  summaryCountText: {
    flex: 1,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 3,
    height: 24,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.pink, 0.12),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.pink, 0.35),
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: Theme.colors.pink,
  },
  dropdownOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dropdownBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Theme.colors.overlay,
  },
  dropdownSheet: {
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: Theme.radii.cardLg,
    borderTopRightRadius: Theme.radii.cardLg,
    borderTopWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 20,
    paddingTop: 16,
    maxHeight: '70%',
  },
  dropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  dropdownTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  dropdownSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: Theme.radii.lg,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  dropdownScroll: {
    paddingVertical: 6,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.borderSubtle,
  },
  dropdownOptionText: {
    flex: 1,
    fontSize: 14,
    color: Theme.colors.textPrimary,
  },
  dropdownFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
  },
  dropdownClearBtn: {
    flex: 1,
    height: 44,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownClearBtnText: {
    color: Theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownDoneBtn: {
    flex: 1,
    height: 44,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownDoneBtnText: {
    color: Theme.colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  searchInput: {
    flex: 1,
    color: Theme.colors.textPrimary,
    fontSize: 13,
  },
  inspectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radii.lg,
    backgroundColor: withAlpha(Theme.colors.primary, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.28),
  },
  inspectBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.lavender,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 10,
  },
  countText: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
  },
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 14,
    gap: 8,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  roomHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  roomTitleCol: {
    flex: 1,
    gap: 4,
  },
  roomName: {
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buildingBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.primary, 0.16),
  },
  buildingBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Theme.colors.lavender,
  },
  seatsText: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
  },
  statusPill: {
    maxWidth: 140,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.pill,
  },
  statusFree: {
    backgroundColor: withAlpha(Theme.colors.mint, 0.16),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.mint, 0.4),
  },
  statusBusy: {
    backgroundColor: withAlpha(Theme.colors.error, 0.14),
    borderWidth: 1,
    borderColor: Theme.colors.errorBorder,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusFreeText: {
    color: Theme.colors.mint,
  },
  statusBusyText: {
    color: Theme.colors.error,
  },
  stripRow: {
    flexDirection: 'row',
    gap: HOUR_CELL_GAP,
  },
  hourCell: {
    height: 28,
    borderRadius: Theme.radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  hourCellFree: {
    backgroundColor: withAlpha(Theme.colors.mint, 0.16),
    borderColor: withAlpha(Theme.colors.mint, 0.35),
  },
  hourCellBusy: {
    backgroundColor: Theme.colors.surfaceGlass,
    borderColor: Theme.colors.border,
  },
  hourCellSelected: {
    borderColor: Theme.colors.primary,
    borderWidth: 2,
  },
  hourCellText: {
    fontSize: 11,
    fontWeight: '700',
  },
  hourCellTextFree: {
    color: Theme.colors.mint,
  },
  hourCellTextBusy: {
    color: Theme.colors.textSecondary,
  },
  courseTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  courseCodeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  courseCode: {
    fontSize: 15,
    fontWeight: '800',
    color: Theme.colors.textPrimary,
  },
  batchBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.primary, 0.18),
  },
  batchBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Theme.colors.lavender,
  },
  kindPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Theme.radii.pill,
    borderWidth: 1,
  },
  kindLecture: {
    backgroundColor: withAlpha(Theme.colors.mint, 0.12),
    borderColor: withAlpha(Theme.colors.mint, 0.35),
  },
  kindLab: {
    backgroundColor: withAlpha(Theme.colors.pink, 0.12),
    borderColor: withAlpha(Theme.colors.pink, 0.35),
  },
  kindPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  kindLectureText: {
    color: Theme.colors.mint,
  },
  kindLabText: {
    color: Theme.colors.pink,
  },
  courseTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    lineHeight: 19,
  },
  courseDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  courseDetailText: {
    flex: 1,
    fontSize: 12,
    color: Theme.colors.textSecondary,
    lineHeight: 17,
  },
  courseMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  courseMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Theme.radii.md,
    backgroundColor: Theme.colors.surfaceGlass,
  },
  courseMetaText: {
    fontSize: 12,
    color: Theme.colors.textPrimary,
    fontWeight: '500',
  },
  cohortTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  cohortTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Theme.radii.sm,
    backgroundColor: withAlpha(Theme.colors.lavender, 0.08),
  },
  cohortTagText: {
    fontSize: 10,
    color: Theme.colors.textSecondary,
    fontWeight: '600',
  },
  moreCohortsText: {
    fontSize: 10,
    color: Theme.colors.textSecondary,
    fontWeight: '600',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  centerText: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.primary,
  },
  retryBtnText: {
    color: Theme.colors.onPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
});
