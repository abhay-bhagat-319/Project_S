import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, FlatList, RefreshControl, ScrollView,
  TouchableOpacity, Modal, SafeAreaView, StatusBar, Animated, Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import MaterialSwitch from '../components/MaterialSwitch';
import { AttendanceItem, AttendanceRecord, AttendanceData } from '../services/CacheService';
import {
  ADMIN_ABSENT_BUFFER,
  AttendanceBufferMode,
  calculateAttendance,
} from '../utils/AttendanceCalc';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

interface WhatIfDelta {
  attend: number;
  miss: number;
}

const DEFAULT_WHAT_IF: WhatIfDelta = { attend: 0, miss: 0 };
const MAX_WHAT_IF_STEP = 50;

function projectAttendance(
  item: AttendanceItem,
  delta: WhatIfDelta,
  bufferMode: AttendanceBufferMode
) {
  const projectedTotal = item.totalClasses + delta.attend + delta.miss;
  const rawProjectedPresent = item.present + delta.attend;
  const rawProjectedAbsent = item.absent + delta.miss;
  const hasSim = delta.attend > 0 || delta.miss > 0;
  const bufferCredits = bufferMode === 'admin' ? ADMIN_ABSENT_BUFFER : 0;

  const trueMetrics = calculateAttendance(rawProjectedPresent, projectedTotal, 0);
  const activeMetrics =
    bufferCredits > 0
      ? calculateAttendance(rawProjectedPresent, projectedTotal, bufferCredits)
      : trueMetrics;
  const baselineMetrics = calculateAttendance(item.present, item.totalClasses, bufferCredits);
  const deltaPct = activeMetrics.percentage - baselineMetrics.percentage;

  return {
    projectedTotal,
    projectedPresent: activeMetrics.effectivePresent,
    projectedAbsent: activeMetrics.effectiveAbsent,
    rawProjectedPresent,
    rawProjectedAbsent,
    bufferApplied: activeMetrics.bufferApplied,
    hasSim,
    trueMetrics,
    baselineMetrics,
    activeMetrics,
    deltaPct,
  };
}

interface AttendanceScreenProps {
  attendanceData: AttendanceData | null;
  bufferMode?: AttendanceBufferMode;
  onBufferModeChange?: (mode: AttendanceBufferMode) => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  isOffline?: boolean;
}

type Filter = 'ALL' | 'PRESENT' | 'ABSENT';

export default function AttendanceScreen({
  attendanceData,
  bufferMode,
  onBufferModeChange,
  onRefresh,
  refreshing,
  isOffline,
}: AttendanceScreenProps) {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [localBufferMode, setLocalBufferMode] = useState<AttendanceBufferMode>('true');
  const activeBufferMode = bufferMode ?? localBufferMode;
  const [whatIfByCourse, setWhatIfByCourse] = useState<Record<string, WhatIfDelta>>({});
  const [expandedWhatIf, setExpandedWhatIf] = useState<Record<string, boolean>>({});
  const [bufferInfoVisible, setBufferInfoVisible] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<AttendanceItem | null>(null);
  const [modalCourse, setModalCourse] = useState<AttendanceItem | null>(null);
  const [filter, setFilter] = useState<Filter>('ALL');

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (selectedCourse) {
      setModalCourse(selectedCourse);
      backdropAnim.setValue(0);
      slideAnim.setValue(SCREEN_HEIGHT);
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 240,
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
    }
  }, [selectedCourse]);

  const handleCloseModal = () => {
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: SCREEN_HEIGHT,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setSelectedCourse(null);
      setModalCourse(null);
    });
  };

  const formattedSyncTime = () => {
    if (!attendanceData) return '';
    try {
      const date = new Date(attendanceData.timestamp);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + date.toLocaleDateString();
    } catch (e) { return ''; }
  };

  const getFilteredRecords = (records?: AttendanceRecord[]): AttendanceRecord[] => {
    if (!records || records.length === 0) return [];
    if (filter === 'ALL') return records;
    const isP = filter === 'PRESENT';
    return records.filter(r => {
      const s = (r.status || '').trim().toUpperCase();
      return isP ? s.startsWith('P') || s.includes('PRESENT') : s.startsWith('A') || s.includes('ABSENT');
    });
  };

  const formatDateToDDMMYYYY = (dateStr?: string): string => {
    if (!dateStr) return 'Class Session';
    const clean = dateStr.trim();

    // YYYY-MM-DD or YYYY/MM/DD
    const ymdMatch = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (ymdMatch) {
      const [, y, m, d] = ymdMatch;
      return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
    }

    // 8-digit YYYYMMDD
    const yyyymmddMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (yyyymmddMatch) {
      const [, y, m, d] = yyyymmddMatch;
      return `${d}-${m}-${y}`;
    }

    // DD-MM-YYYY or DD/MM/YYYY
    const dmyMatch = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmyMatch) {
      const [, d, m, y] = dmyMatch;
      return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
    }

    // ISO timestamp / date string fallback
    const parsed = new Date(clean);
    if (!isNaN(parsed.getTime()) && clean.length >= 8) {
      const d = String(parsed.getDate()).padStart(2, '0');
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const y = parsed.getFullYear();
      return `${d}-${m}-${y}`;
    }

    return clean;
  };

  const renderRecordItem = ({ item }: { item: AttendanceRecord }) => {
    const s = (item.status || '').trim().toUpperCase();
    const isPresent = s.startsWith('P') || s.includes('PRESENT');

    return (
      <View style={styles.recordRow}>
        <View style={[styles.recordIndicator, { backgroundColor: isPresent ? theme.colors.success : theme.colors.error }]} />
        <View style={styles.recordTextContainer}>
          <Text style={styles.recordDateText}>{formatDateToDDMMYYYY(item.date)}</Text>
          <Text style={styles.recordSubText}>{isPresent ? 'Attended' : 'Missed class'}</Text>
        </View>
        <View style={[
          styles.recordBadge,
          { backgroundColor: isPresent ? theme.colors.successSoft : theme.colors.errorSoft }
        ]}>
          <Text style={[styles.recordStatusText, { color: isPresent ? theme.colors.success : theme.colors.error }]}>
            {isPresent ? 'PRESENT' : 'ABSENT'}
          </Text>
        </View>
      </View>
    );
  };

  const handleSelectMode = (mode: AttendanceBufferMode) => {
    if (onBufferModeChange) {
      onBufferModeChange(mode);
    } else {
      setLocalBufferMode(mode);
    }
  };

  const getWhatIf = (courseCode?: string): WhatIfDelta =>
    courseCode ? whatIfByCourse[courseCode] || DEFAULT_WHAT_IF : DEFAULT_WHAT_IF;

  const stepWhatIf = (courseCode: string, field: 'attend' | 'miss', deltaStep: number) => {
    setWhatIfByCourse((prev) => {
      const current = prev[courseCode] || DEFAULT_WHAT_IF;
      const nextVal = Math.max(0, Math.min(MAX_WHAT_IF_STEP, current[field] + deltaStep));
      const updated: WhatIfDelta = { ...current, [field]: nextVal };
      if (updated.attend === 0 && updated.miss === 0) {
        const { [courseCode]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [courseCode]: updated };
    });
  };

  const resetWhatIf = (courseCode: string) => {
    setWhatIfByCourse((prev) => {
      if (!prev[courseCode]) return prev;
      const { [courseCode]: _, ...rest } = prev;
      return rest;
    });
  };

  const toggleExpandWhatIf = (courseCode: string) => {
    setExpandedWhatIf((prev) => ({
      ...prev,
      [courseCode]: !prev[courseCode],
    }));
  };

  const renderWhatIfSteppers = (courseCode: string, delta: WhatIfDelta) => {
    const canDecAttend = delta.attend > 0;
    const canIncAttend = delta.attend < MAX_WHAT_IF_STEP;
    const canDecMiss = delta.miss > 0;
    const canIncMiss = delta.miss < MAX_WHAT_IF_STEP;

    return (
      <View style={styles.stepperGrid}>
        <View style={styles.stepperBox}>
          <Text style={[styles.stepperTitle, { color: theme.colors.success }]}>Attend Next</Text>
          <View style={styles.stepperControls}>
            <TouchableOpacity
              style={[styles.stepBtn, !canDecAttend && styles.stepBtnDisabled]}
              disabled={!canDecAttend}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => stepWhatIf(courseCode, 'attend', -1)}
            >
              <Ionicons
                name="remove"
                size={14}
                color={canDecAttend ? theme.colors.textPrimary : theme.colors.textSecondary}
              />
            </TouchableOpacity>
            <Text style={[styles.stepValue, delta.attend > 0 && { color: theme.colors.success }]}>
              {delta.attend > 0 ? `+${delta.attend}` : '0'}
            </Text>
            <TouchableOpacity
              style={[styles.stepBtn, styles.stepBtnAttend, !canIncAttend && styles.stepBtnDisabled]}
              disabled={!canIncAttend}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => stepWhatIf(courseCode, 'attend', 1)}
            >
              <Ionicons name="add" size={14} color={theme.colors.success} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.stepperBox}>
          <Text style={[styles.stepperTitle, { color: theme.colors.error }]}>Miss Next</Text>
          <View style={styles.stepperControls}>
            <TouchableOpacity
              style={[styles.stepBtn, !canDecMiss && styles.stepBtnDisabled]}
              disabled={!canDecMiss}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => stepWhatIf(courseCode, 'miss', -1)}
            >
              <Ionicons
                name="remove"
                size={14}
                color={canDecMiss ? theme.colors.textPrimary : theme.colors.textSecondary}
              />
            </TouchableOpacity>
            <Text style={[styles.stepValue, delta.miss > 0 && { color: theme.colors.error }]}>
              {delta.miss > 0 ? `+${delta.miss}` : '0'}
            </Text>
            <TouchableOpacity
              style={[styles.stepBtn, styles.stepBtnMiss, !canIncMiss && styles.stepBtnDisabled]}
              disabled={!canIncMiss}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => stepWhatIf(courseCode, 'miss', 1)}
            >
              <Ionicons name="add" size={14} color={theme.colors.error} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderAttendanceCard = ({ item }: { item: AttendanceItem }) => {
    const delta = getWhatIf(item.courseCode);
    const {
      projectedTotal,
      projectedPresent,
      projectedAbsent,
      bufferApplied,
      hasSim,
      trueMetrics,
      baselineMetrics,
      activeMetrics,
      deltaPct,
    } = projectAttendance(item, delta, activeBufferMode);
    const { percentage, isAbove, message, value } = activeMetrics;
    const recordsCount = item.records ? item.records.length : 0;
    const isExpanded = !!expandedWhatIf[item.courseCode];
    const showAdminNote = activeBufferMode === 'admin' && item.totalClasses > 0;

    return (
      <View
        style={[
          styles.card,
          (hasSim || bufferApplied > 0) && isAbove && styles.simulatedCard,
          !isAbove && styles.warningCard,
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            setSelectedCourse(item);
            setFilter('ALL');
          }}
        >
          <View style={styles.cardHeader}>
            <View style={styles.titleColumn}>
              <View style={styles.codeRow}>
                <Text style={styles.courseCode}>{item.courseCode}</Text>
                {item.instructor ? (
                  <Text style={styles.instructorText} numberOfLines={1}>• {item.instructor}</Text>
                ) : null}
              </View>
              <Text style={styles.courseTitle} numberOfLines={1}>{item.courseTitle}</Text>
            </View>
            <View style={[
              styles.percentContainer,
              {
                borderColor: hasSim || bufferApplied > 0
                  ? withAlpha(theme.colors.primary, 0.5)
                  : isAbove
                    ? withAlpha(theme.colors.success, 0.3)
                    : withAlpha(theme.colors.error, 0.3),
              },
            ]}>
              <Text style={[
                styles.percentageText,
                { color: isAbove ? theme.colors.success : theme.colors.error },
              ]}>
                {percentage.toFixed(1)}%
              </Text>
            </View>
          </View>

          {(hasSim || showAdminNote) && (
            <View style={styles.simCompareRow}>
              <Text style={styles.simCompareBase} numberOfLines={1}>
                {hasSim
                  ? activeBufferMode === 'admin'
                    ? `True ${trueMetrics.percentage.toFixed(1)}% · Base ${baselineMetrics.percentage.toFixed(1)}%`
                    : `Actual ${baselineMetrics.percentage.toFixed(1)}% (${item.present}/${item.totalClasses})`
                  : `True ${trueMetrics.percentage.toFixed(1)}% (${item.present}P/${item.absent}A)`}
              </Text>
              <Text
                style={[
                  styles.simCompareDelta,
                  {
                    color: hasSim
                      ? deltaPct >= 0
                        ? theme.colors.success
                        : theme.colors.error
                      : isAbove
                        ? theme.colors.success
                        : theme.colors.error,
                  },
                ]}
              >
                {hasSim
                  ? `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}% sim${bufferApplied > 0 ? ` · +${bufferApplied} buf` : ''}`
                  : `${bufferApplied > 0 ? `+${bufferApplied} buffered · ` : ''}${isAbove ? 'Allowed' : 'Below 75%'}`}
              </Text>
            </View>
          )}

          {/* Progress Bar with fixed 75% threshold marker */}
          <View style={styles.progressBarBg}>
            <View style={[
              styles.progressBarFill,
              {
                width: `${Math.min(100, percentage)}%`,
                backgroundColor: isAbove ? theme.colors.primary : theme.colors.error,
              },
            ]} />
            <View style={[styles.targetMarker, { left: '75%' }]} />
          </View>

          {/* Stats Row */}
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Total</Text>
              <Text style={styles.statVal}>{projectedTotal}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Present</Text>
              <Text style={[styles.statVal, { color: theme.colors.success }]}>{projectedPresent}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Absent</Text>
              <Text style={[styles.statVal, { color: theme.colors.error }]}>{projectedAbsent}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>{isAbove ? 'Can Miss' : 'Need'}</Text>
              <Text style={[styles.statVal, { color: isAbove ? theme.colors.lavender : theme.colors.error }]}>
                {value} {value === 1 ? 'class' : 'classes'}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Inline What-If Stepper Section */}
        {isExpanded && (
          <View style={styles.whatIfSection}>
            <View style={styles.whatIfHeader}>
              <View style={styles.whatIfHeaderLeft}>
                <Ionicons name="calculator-outline" size={15} color={theme.colors.primary} />
                <Text style={styles.whatIfHeaderText}>What-If</Text>
                <View
                  style={[
                    styles.whatIfModeBadge,
                    activeBufferMode === 'admin' && styles.whatIfModeBadgeAdmin,
                  ]}
                >
                  <Text
                    style={[
                      styles.whatIfModeBadgeText,
                      activeBufferMode === 'admin' && styles.whatIfModeBadgeTextAdmin,
                    ]}
                  >
                    {activeBufferMode === 'admin' ? 'Admin (+3 Buffer)' : 'True'}
                  </Text>
                </View>
              </View>
              {hasSim && (
                <TouchableOpacity
                  style={styles.resetPill}
                  activeOpacity={0.75}
                  onPress={() => resetWhatIf(item.courseCode)}
                >
                  <Ionicons name="refresh" size={13} color={theme.colors.lavender} />
                  <Text style={styles.resetPillText}>Reset</Text>
                </TouchableOpacity>
              )}
            </View>

            {renderWhatIfSteppers(item.courseCode, delta)}

            <View style={styles.whatIfAdviceRow}>
              <Ionicons
                name={isAbove ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                size={16}
                color={isAbove ? theme.colors.primary : theme.colors.error}
                style={{ marginRight: 8 }}
              />
              <Text
                style={[
                  styles.whatIfAdviceText,
                  { color: isAbove ? theme.colors.textSecondary : theme.colors.error },
                ]}
              >
                {message}
              </Text>
            </View>
          </View>
        )}

        {/* View Details & What-If Toggle Footer */}
        <View style={styles.cardFooter}>
          <TouchableOpacity
            style={styles.cardFooterLink}
            activeOpacity={0.75}
            onPress={() => {
              setSelectedCourse(item);
              setFilter('ALL');
            }}
          >
            <Text style={styles.cardFooterText} numberOfLines={1}>
              {recordsCount > 0 ? `View ${recordsCount} class logs & history` : 'View detailed attendance metrics'}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={theme.colors.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.whatIfToggleBtn,
              (isExpanded || hasSim) && styles.whatIfToggleBtnActive,
            ]}
            activeOpacity={0.75}
            onPress={() => toggleExpandWhatIf(item.courseCode)}
          >
            <Ionicons
              name={isExpanded ? 'chevron-up' : 'calculator-outline'}
              size={13}
              color={isExpanded || hasSim ? theme.colors.lavender : theme.colors.textSecondary}
            />
            <Text
              style={[
                styles.whatIfToggleText,
                (isExpanded || hasSim) && styles.whatIfToggleTextActive,
              ]}
            >
              {hasSim
                ? `Sim +${delta.attend}/-${delta.miss}`
                : isExpanded
                  ? 'Hide'
                  : 'What-If'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const selectedMetrics = selectedCourse
    ? calculateAttendance(
        selectedCourse.present,
        selectedCourse.totalClasses,
        activeBufferMode === 'admin' ? ADMIN_ABSENT_BUFFER : 0
      )
    : null;

  const recordsList = selectedCourse ? getFilteredRecords(selectedCourse.records) : [];

  return (
    <View style={styles.container}>
      {attendanceData && (
        <View style={styles.syncBanner}>
          <Ionicons name="sync-outline" size={14} color={theme.colors.textSecondary} />
          <Text style={styles.syncBannerText}>Cached from {formattedSyncTime()}</Text>
        </View>
      )}

      {/* True vs Admin (+3 Absent Buffer) Toggle */}
      <View style={styles.bufferBar}>
        <View style={styles.bufferLabelCol}>
          <View style={styles.bufferTitleRow}>
            <Text style={styles.bufferLabel}>Admin 3-Class Buffer</Text>
            <Text
              style={[
                styles.bufferStateText,
                {
                  color:
                    activeBufferMode === 'admin'
                      ? theme.colors.primary
                      : theme.colors.textSecondary,
                },
              ]}
            >
              {activeBufferMode === 'admin' ? 'ON' : 'OFF · True'}
            </Text>
          </View>
          <Text style={styles.bufferSubLabel} numberOfLines={1}>
            {activeBufferMode === 'admin'
              ? '3 absents counted as present'
              : 'Switch for admin (+3)'}
          </Text>
        </View>
        <View style={styles.bufferControlsRow}>
          <TouchableOpacity
            style={styles.infoIconBtn}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => setBufferInfoVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Buffer calculation info and risks"
          >
            <Ionicons name="information-circle-outline" size={20} color={theme.colors.lavender} />
          </TouchableOpacity>
          <MaterialSwitch
            value={activeBufferMode === 'admin'}
            onValueChange={(enabled) => handleSelectMode(enabled ? 'admin' : 'true')}
            accessibilityLabel="Toggle between true and admin 3-class buffer attendance values"
          />
        </View>
      </View>

      <FlatList
        data={attendanceData?.items || []}
        extraData={{ activeBufferMode, whatIfByCourse, expandedWhatIf }}
        keyExtractor={(item) => item.courseCode}
        renderItem={renderAttendanceCard}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
            progressBackgroundColor={theme.colors.surface}
          />
        }
        ListEmptyComponent={
          <ScrollView
            contentContainerStyle={[
              styles.emptyContainer,
              { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom }
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[theme.colors.primary]}
                tintColor={theme.colors.primary}
                progressBackgroundColor={theme.colors.surface}
              />
            }
          >
            <Ionicons name="calendar-outline" size={54} color={theme.colors.textSecondary} />
            <Text style={styles.emptyTitle}>No Attendance Data</Text>
            <Text style={styles.emptySub}>Swipe down to sync portal data.</Text>
          </ScrollView>
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom }
        ]}
      />

      {/* Date-wise Detailed Modal */}
      <Modal
        visible={!!modalCourse}
        animationType="none"
        transparent
        onRequestClose={handleCloseModal}
        statusBarTranslucent={true}
      >
        <View style={styles.modalOverlay}>
          {/* Animated Backdrop: Fades In / Out smoothly on the spot */}
          <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
            <TouchableOpacity
              style={styles.modalDismiss}
              activeOpacity={1}
              onPress={handleCloseModal}
            />
          </Animated.View>

          {/* Animated Modal Sheet: Slides up from bottom */}
          <Animated.View
            style={[
              styles.modalSheet,
              { transform: [{ translateY: slideAnim }] },
            ]}
          >
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

            {/* Handle */}
            <View style={styles.sheetHandle} />

            {/* Header */}
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetCourseCode}>{selectedCourse?.courseCode}</Text>
                <Text style={styles.sheetCourseTitle} numberOfLines={2}>{selectedCourse?.courseTitle}</Text>
                {selectedCourse?.instructor ? (
                  <Text style={styles.sheetInstructor}>Instructor: {selectedCourse.instructor}</Text>
                ) : null}
              </View>
              <TouchableOpacity onPress={handleCloseModal} style={styles.closeBtn}>
                <Ionicons name="close-circle" size={26} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Quick Metrics Summary Bar */}
            {selectedCourse && selectedMetrics && (
              <View style={styles.modalMetricsContainer}>
                <View style={styles.metricCard}>
                  <Text style={styles.metricVal}>{selectedCourse.totalClasses}</Text>
                  <Text style={styles.metricLbl}>Classes</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={[styles.metricVal, { color: theme.colors.success }]}>
                    {selectedMetrics.effectivePresent}
                  </Text>
                  <Text style={styles.metricLbl}>Present</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={[styles.metricVal, { color: theme.colors.error }]}>
                    {selectedMetrics.effectiveAbsent}
                  </Text>
                  <Text style={styles.metricLbl}>Absent</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={[
                    styles.metricVal,
                    { color: selectedMetrics.isAbove ? theme.colors.success : theme.colors.error }
                  ]}>
                    {selectedMetrics.percentage.toFixed(1)}%
                  </Text>
                  <Text style={styles.metricLbl}>Attendance</Text>
                </View>
              </View>
            )}

            {/* Strategy / Advice Box */}
            {selectedMetrics && (
              <View style={[
                styles.modalAdviceBox,
                { backgroundColor: selectedMetrics.isAbove ? withAlpha(theme.colors.primary, 0.12) : withAlpha(theme.colors.error, 0.12) }
              ]}>
                <Ionicons
                  name={selectedMetrics.isAbove ? "shield-checkmark" : "warning"}
                  size={20}
                  color={selectedMetrics.isAbove ? theme.colors.primary : theme.colors.error}
                  style={{ marginRight: 10, marginTop: 2 }}
                />
                <Text style={[styles.modalAdviceText, { color: selectedMetrics.isAbove ? theme.colors.textPrimary : theme.colors.error }]}>
                  {selectedMetrics.message}
                </Text>
              </View>
            )}

            {/* Filter Chips */}
            <View style={styles.filterRow}>
              {(['ALL', 'PRESENT', 'ABSENT'] as Filter[]).map(f => {
                const count = f === 'ALL'
                  ? (selectedCourse?.records?.length || 0)
                  : (selectedCourse?.records || []).filter(r => {
                    const s = (r.status || '').toUpperCase();
                    return f === 'PRESENT' ? s.startsWith('P') : s.startsWith('A');
                  }).length;

                return (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFilter(f)}
                    style={[styles.chip, filter === f && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                      {f === 'ALL' ? 'All' : f === 'PRESENT' ? 'Present' : 'Absent'} ({count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Records List */}
            <FlatList
              data={recordsList}
              keyExtractor={(_, index) => index.toString()}
              renderItem={renderRecordItem}
              contentContainerStyle={[
                styles.recordsListContainer,
                { paddingBottom: Math.max(24, insets.bottom + 20) }
              ]}
              ListEmptyComponent={
                <View style={styles.noRecordsBox}>
                  <Ionicons name="document-text-outline" size={40} color={theme.colors.textSecondary} />
                  <Text style={styles.noRecordsTitle}>No Session Records</Text>
                  <Text style={styles.noRecordsSub}>
                    {selectedCourse?.records && selectedCourse.records.length > 0
                      ? 'No records match the current filter.'
                      : 'Detailed date logs have not been published by the instructor yet.'}
                  </Text>
                </View>
              }
            />
          </Animated.View>
        </View>
      </Modal>

      {/* Buffer Explanation & Risks Modal */}
      <Modal
        visible={bufferInfoVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setBufferInfoVisible(false)}
        statusBarTranslucent={true}
      >
        <View style={styles.infoModalOverlay}>
          <TouchableOpacity
            style={styles.infoBackdrop}
            activeOpacity={1}
            onPress={() => setBufferInfoVisible(false)}
          />
          <View style={styles.infoCard}>
            <View style={styles.infoHeader}>
              <View style={styles.infoTitleRow}>
                <Ionicons name="information-circle" size={22} color={theme.colors.primary} />
                <Text style={styles.infoTitle}>Admin 3-Class Buffer</Text>
              </View>
              <TouchableOpacity
                onPress={() => setBufferInfoVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={24} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.infoSection}>
              <Text style={styles.infoSectionTitle}>How the calculation works</Text>
              <Text style={styles.infoBody}>
                • Turning this toggle <Text style={styles.infoBold}>ON</Text> treats up to{' '}
                <Text style={styles.infoBold}>3 absent classes</Text> per course as present before calculating the 75% cutoff.
              </Text>
              <Text style={styles.infoBody}>
                • Courses reaching <Text style={styles.infoBold}>75% or higher</Text> after this buffer are generally treated as allowed for exams; courses still below 75% remain short.
              </Text>
              <Text style={styles.infoBody}>
                • Keep the toggle <Text style={styles.infoBold}>OFF</Text> to track your exact true Shiksha attendance counts.
              </Text>
            </View>

            <View style={styles.riskBox}>
              <View style={styles.riskHeader}>
                <Ionicons name="warning" size={16} color={theme.colors.error} />
                <Text style={styles.riskTitle}>Risks & Important Cautions</Text>
              </View>
              <Text style={styles.riskBody}>
                • <Text style={styles.infoBold}>Discretionary, not guaranteed:</Text> Admin relaxation policies can change by semester, instructor, or committee review.
              </Text>
              <Text style={styles.riskBody}>
                • <Text style={styles.infoBold}>Zero safety cushion:</Text> Planning around the 3-class buffer leaves no room for sudden illness, extra scheduled classes, or different lab/tutorial rules.
              </Text>
              <Text style={styles.riskBody}>
                • <Text style={styles.infoBold}>True record stays unchanged:</Text> Always try to stay at or above 75% in True mode when possible.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.infoCloseBtn}
              activeOpacity={0.8}
              onPress={() => setBufferInfoVisible(false)}
            >
              <Text style={styles.infoCloseBtnText}>Got it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  listContent: { padding: Theme.spacing.padding, paddingTop: 10, paddingBottom: 40 },

  offlineBanner: {
    backgroundColor: Theme.colors.error, flexDirection: 'row',
    justifyContent: 'center', alignItems: 'center',
    paddingVertical: 8, paddingHorizontal: Theme.spacing.padding,
  },
  bannerText: { color: Theme.colors.onPrimary, fontSize: 12, fontWeight: 'bold', marginLeft: 8 },
  campusBanner: {
    backgroundColor: Theme.colors.warningSoftBg,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.warningBorder,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: Theme.spacing.padding,
  },
  campusBannerText: {
    color: Theme.colors.warning,
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 6,
  },
  syncBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingTop: 6, paddingBottom: 4 },
  syncBannerText: { color: Theme.colors.textSecondary, fontSize: 11, marginLeft: 6 },

  // True vs Admin (+3) Buffer Toggle
  bufferBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Theme.spacing.padding,
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    gap: 12,
  },
  bufferLabelCol: {
    flex: 1,
  },
  bufferTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bufferLabel: {
    color: Theme.colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  bufferStateText: {
    fontSize: 11,
    fontWeight: '700',
  },
  bufferSubLabel: {
    color: Theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 3,
    lineHeight: 15,
  },
  bufferControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoIconBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Cards
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    padding: Theme.spacing.padding,
    marginBottom: Theme.spacing.gap,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Theme.isDark ? 0.25 : 0.08,
    shadowRadius: 8,
    elevation: Theme.isDark ? 4 : 2,
  },
  warningCard: { borderColor: Theme.colors.error, borderWidth: 1.5 },
  simulatedCard: { borderColor: withAlpha(Theme.colors.primary, 0.55), borderWidth: 1.5 },
  simCompareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  simCompareBase: {
    flexShrink: 1,
    marginRight: 8,
    color: Theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  simCompareDelta: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  titleColumn: { flex: 1, marginRight: 10 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  courseCode: { fontSize: 14, fontWeight: 'bold', color: Theme.colors.primary },
  instructorText: { fontSize: 12, color: Theme.colors.textSecondary, flex: 1 },
  courseTitle: { fontSize: 16, fontWeight: '700', color: Theme.colors.textPrimary, marginTop: 4 },

  percentContainer: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: Theme.radii.widget,
    backgroundColor: Theme.colors.background, borderWidth: 1, borderColor: Theme.colors.border,
  },
  percentageText: { fontSize: 16, fontWeight: 'bold' },

  progressBarBg: {
    position: 'relative',
    height: 8, backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.pill, marginBottom: 16, overflow: 'hidden',
  },
  progressBarFill: { height: '100%', borderRadius: Theme.radii.pill },
  targetMarker: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.75),
    zIndex: 2,
  },

  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Theme.isDark ? withAlpha(Theme.colors.black, 0.2) : Theme.colors.canvas,
    borderRadius: Theme.radii.widget,
    padding: 12,
    marginBottom: 12,
  },
  statBox: { alignItems: 'center' },
  statLabel: { color: Theme.colors.textSecondary, fontSize: 11, marginBottom: 2 },
  statVal: { color: Theme.colors.textPrimary, fontWeight: 'bold', fontSize: 14 },

  alertContainer: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: Theme.radii.widget, padding: 12,
  },
  alertIcon: { marginRight: 8 },
  alertText: { flex: 1, fontSize: 12, lineHeight: 16, fontWeight: '500' },

  // What-If Simulator (flat on card, single-level steppers)
  whatIfSection: {
    marginTop: 4,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
  },
  whatIfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  whatIfHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    marginRight: 8,
  },
  whatIfHeaderText: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.lavender,
  },
  whatIfModeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.07),
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  whatIfModeBadgeAdmin: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.18),
    borderColor: withAlpha(Theme.colors.primary, 0.42),
  },
  whatIfModeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Theme.colors.textSecondary,
  },
  whatIfModeBadgeTextAdmin: {
    color: Theme.colors.lavender,
  },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.primary, 0.2),
    borderWidth: 1,
    borderColor: Theme.colors.primaryBorder,
  },
  resetPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.lavender,
  },
  stepperGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  stepperBox: {
    flex: 1,
    backgroundColor: Theme.isDark ? withAlpha(Theme.colors.black, 0.22) : Theme.colors.canvas,
    borderRadius: Theme.radii.widget,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  stepperTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: Theme.radii.lg,
    backgroundColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  stepBtnAttend: {
    backgroundColor: withAlpha(Theme.colors.success, 0.16),
    borderColor: Theme.colors.successBorder,
  },
  stepBtnMiss: {
    backgroundColor: withAlpha(Theme.colors.error, 0.16),
    borderColor: Theme.colors.errorBorder,
  },
  stepBtnDisabled: {
    opacity: 0.3,
  },
  stepValue: {
    fontSize: 15,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    minWidth: 22,
    textAlign: 'center',
  },
  whatIfAdviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 2,
  },
  whatIfAdviceText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.surfaceGlassStrong,
    gap: 10,
  },
  cardFooterLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardFooterText: {
    flexShrink: 1,
    fontSize: 12,
    color: Theme.colors.primary,
    fontWeight: '600',
  },
  whatIfToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  whatIfToggleBtnActive: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.18),
    borderColor: withAlpha(Theme.colors.primary, 0.45),
  },
  whatIfToggleText: {
    fontSize: 11,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  whatIfToggleTextActive: {
    color: Theme.colors.lavender,
  },

  // Empty State
  emptyContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 120 },
  emptyTitle: { color: Theme.colors.textPrimary, fontSize: 18, fontWeight: 'bold', marginTop: 16 },
  emptySub: { color: Theme.colors.textSecondary, fontSize: 13, marginTop: 6, textAlign: 'center' },

  // Bottom Sheet Modal
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: Theme.colors.overlay },
  modalDismiss: { flex: 1 },
  modalSheet: {
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: Theme.radii.card, borderTopRightRadius: Theme.radii.card,
    borderBottomLeftRadius: Theme.radii.none, borderBottomRightRadius: Theme.radii.none,
    maxHeight: '85%', minHeight: '60%',
    width: '100%',
  },
  sheetHandle: {
    width: 44, height: 5, borderRadius: Theme.radii.xs,
    backgroundColor: Theme.colors.border,
    alignSelf: 'center', marginTop: 10, marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingHorizontal: 20, paddingBottom: 14,
    borderBottomWidth: 1, borderBottomColor: Theme.colors.border,
  },
  sheetCourseCode: { fontSize: 13, fontWeight: 'bold', color: Theme.colors.primary, marginBottom: 2 },
  sheetCourseTitle: { fontSize: 17, fontWeight: '700', color: Theme.colors.textPrimary },
  sheetInstructor: { fontSize: 12, color: Theme.colors.textSecondary, marginTop: 4 },
  closeBtn: { padding: 4, marginLeft: 12 },

  // Modal Metrics
  modalMetricsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Theme.colors.background,
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: Theme.radii.widget,
  },
  metricCard: { alignItems: 'center' },
  metricVal: { fontSize: 16, fontWeight: 'bold', color: Theme.colors.textPrimary },
  metricLbl: { fontSize: 11, color: Theme.colors.textSecondary, marginTop: 2 },

  modalAdviceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: Theme.radii.widget,
    padding: 12,
  },
  modalAdviceText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: '500' },

  // Filter Chips
  filterRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12, gap: 8,
  },
  chip: {
    paddingHorizontal: 14, paddingVertical: 6,
    borderRadius: Theme.radii.pill, borderWidth: 1,
    borderColor: Theme.colors.border, backgroundColor: Theme.colors.background,
  },
  chipActive: { backgroundColor: Theme.colors.primary, borderColor: Theme.colors.primary },
  chipText: { fontSize: 12, color: Theme.colors.textSecondary, fontWeight: '600' },
  chipTextActive: { color: Theme.colors.onPrimary },

  // Records List
  recordsListContainer: { paddingHorizontal: 16, paddingBottom: 20 },
  recordRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Theme.colors.borderSubtle,
  },
  recordIndicator: { width: 8, height: 8, borderRadius: Theme.radii.xs, marginRight: 12 },
  recordTextContainer: { flex: 1 },
  recordDateText: { fontSize: 14, color: Theme.colors.textPrimary, fontWeight: '600' },
  recordSubText: { fontSize: 11, color: Theme.colors.textSecondary, marginTop: 2 },
  recordBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Theme.radii.pill },
  recordStatusText: { fontSize: 11, fontWeight: '700' },

  noRecordsBox: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20 },
  noRecordsTitle: { color: Theme.colors.textPrimary, fontSize: 15, fontWeight: 'bold', marginTop: 12 },
  noRecordsSub: { color: Theme.colors.textSecondary, fontSize: 12, marginTop: 6, textAlign: 'center', lineHeight: 16 },

  // Buffer Info & Risks Modal
  infoModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  infoBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: withAlpha(Theme.colors.black, 0.72),
  },
  infoCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  infoTitle: {
    color: Theme.colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  infoSection: {
    marginBottom: 14,
    gap: 6,
  },
  infoSectionTitle: {
    color: Theme.colors.lavender,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  infoBody: {
    color: Theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  infoBold: {
    color: Theme.colors.textPrimary,
    fontWeight: '700',
  },
  riskBox: {
    backgroundColor: withAlpha(Theme.colors.error, 0.1),
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.error, 0.28),
    padding: 12,
    gap: 6,
    marginBottom: 16,
  },
  riskHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  riskTitle: {
    color: Theme.colors.error,
    fontSize: 12,
    fontWeight: '700',
  },
  riskBody: {
    color: Theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  infoCloseBtn: {
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.pill,
    paddingVertical: 11,
    alignItems: 'center',
  },
  infoCloseBtnText: {
    color: Theme.colors.onPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
});
