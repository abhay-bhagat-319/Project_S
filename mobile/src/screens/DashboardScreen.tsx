import React, { useState, useRef } from 'react';
import { StyleSheet, Text, View, Image, ScrollView, TouchableOpacity, Modal, FlatList, Dimensions, Alert, RefreshControl, Animated } from 'react-native';
import Svg, { Line, Circle, Polyline, Text as SvgText, Rect, Path, Defs, LinearGradient as SvgLinearGradient, Stop, G } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { CalendarDots, Table, FileText, ClipboardText } from 'phosphor-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ProfileData } from '../services/CacheService';
import { MortarboardLogo } from '../components/MortarboardLogo';
import StudentIdCardModal from './StudentIdCardModal';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

interface DashboardScreenProps {
  profileData: ProfileData | null;
  onNavigateToTab?: (tab: 'Profile' | 'Attendance' | 'Courses' | 'Settings') => void;
  onOpenAcademicSchedules?: () => void;
  onOpenReports?: () => void;
  onOpenTimetable?: () => void;
  onRefresh?: () => Promise<void>;
  refreshing?: boolean;
}

export default function DashboardScreen({
  profileData,
  onNavigateToTab,
  onOpenAcademicSchedules,
  onOpenReports,
  onOpenTimetable,
  onRefresh,
  refreshing = false,
}: DashboardScreenProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [modalVisible, setModalVisible] = useState(false);
  const [modalType, setModalType] = useState<'passed' | 'failed'>('passed');
  const [idCardVisible, setIdCardVisible] = useState(false);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  if (!profileData) {
    return (
      <View style={styles.loadingContainer}>
        <MortarboardLogo size={72} color={theme.colors.primary} style={{ marginBottom: 16 }} />
        <Text style={styles.loadingText}>No profile cache found. Swipe down to sync.</Text>
      </View>
    );
  }

  const { name, roll, dept, passedCourses, failedCourses, performance, photoBase64, photoUrl } = profileData;

  const showModal = (type: 'passed' | 'failed') => {
    setModalType(type);
    setModalVisible(true);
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
  };

  const handleDismissModal = () => {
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
      setModalVisible(false);
    });
  };

  const avatarUri = photoBase64 || photoUrl;

  // --- SVG Custom Chart Configuration ---
  const screenWidth = Dimensions.get('window').width - 40; // width padding
  const chartHeight = 220;
  const paddingLeft = 35;
  const paddingRight = 15;
  const paddingTop = 20;
  const paddingBottom = 30;

  const chartWidth = screenWidth - paddingLeft - paddingRight;
  const chartInnerHeight = chartHeight - paddingTop - paddingBottom;

  // Y bounds are strictly 1.0 to 10.0
  const minY = 1.0;
  const maxY = 10.0;

  const getX = (index: number, total: number) => {
    if (total <= 1) return paddingLeft + chartWidth / 2;
    return paddingLeft + (index / (total - 1)) * chartWidth;
  };

  const getY = (value: number) => {
    const clampedValue = Math.min(Math.max(value, minY), maxY);
    const ratio = (clampedValue - minY) / (maxY - minY);
    // SVG coordinates start from top-left, so subtract from height
    return paddingTop + chartInnerHeight - (ratio * chartInnerHeight);
  };

  // Grid lines values (CPI / GPA levels)
  const gridLines = [2.0, 4.0, 6.0, 8.0, 10.0];

  // Map performance records to coordinates
  const pointsSPI = performance.map((p, i) => ({ x: getX(i, performance.length), y: getY(p.spi) }));
  const pointsCPI = performance.map((p, i) => ({ x: getX(i, performance.length), y: getY(p.cpi) }));

  const spiPolylineString = pointsSPI.map(p => `${p.x},${p.y}`).join(' ');
  const cpiPolylineString = pointsCPI.map(p => `${p.x},${p.y}`).join(' ');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom }
      ]}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.surface}
          />
        ) : undefined
      }
    >

      {/* Profile Header Card */}
      <TouchableOpacity
        style={styles.profileCard}
        activeOpacity={0.85}
        onPress={() => setIdCardVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Open Digital Student ID Card"
      >
        <View style={styles.avatarContainer}>
          {avatarUri ? (
            <Image
              source={{ uri: avatarUri }}
              style={styles.avatar}
              defaultSource={require('../../assets/icon_purple.png')}
            />
          ) : (
            <Ionicons name="person" size={44} color={theme.colors.primary} />
          )}
        </View>
        <View style={styles.profileDetails}>
          <Text style={styles.profileName} numberOfLines={1}>{name}</Text>
          <Text style={styles.profileMeta}>Roll Number: {roll}</Text>
          <Text style={styles.profileMeta}>{dept}</Text>
          <View style={styles.badgeContainer}>
            <View style={[styles.cpiBadge, { backgroundColor: theme.colors.primary }]}>
              <Text style={styles.cpiBadgeText}>
                CPI: {performance.length > 0 ? performance[performance.length - 1].cpi.toFixed(2) : 'N/A'}
              </Text>
            </View>
            <View style={styles.idCardHintPill}>
              <Ionicons name="id-card-outline" size={12} color={theme.colors.lavender} />
              <Text style={styles.idCardHintText}>ID Card</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>

      {/* Quick Access Action Bar */}
      <Text style={styles.sectionTitle}>Quick Access</Text>
      <View style={styles.quickAccessGrid}>
        {/* DOAA Schedules */}
        <TouchableOpacity
          style={styles.quickActionTile}
          activeOpacity={0.75}
          onPress={() => onOpenAcademicSchedules && onOpenAcademicSchedules()}
        >
          <View style={styles.quickActionIconContainer}>
            <CalendarDots weight="duotone" size={26} color={theme.colors.primary} />
          </View>
          <View style={styles.quickActionLabelContainer}>
            <Text
              style={styles.quickActionLabel}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              DOAA{'\n'}Schedule
            </Text>
          </View>
        </TouchableOpacity>

        {/* Timetable */}
        <TouchableOpacity
          style={styles.quickActionTile}
          activeOpacity={0.75}
          onPress={() => onOpenTimetable && onOpenTimetable()}
        >
          <View style={styles.quickActionIconContainer}>
            <Table weight="duotone" size={26} color={theme.colors.lavender} />
          </View>
          <View style={styles.quickActionLabelContainer}>
            <Text
              style={styles.quickActionLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              Timetable
            </Text>
          </View>
        </TouchableOpacity>

        {/* Grade Reports */}
        <TouchableOpacity
          style={styles.quickActionTile}
          activeOpacity={0.75}
          onPress={() => onOpenReports && onOpenReports()}
        >
          <View style={styles.quickActionIconContainer}>
            <FileText weight="duotone" size={26} color={theme.colors.pink} />
          </View>
          <View style={styles.quickActionLabelContainer}>
            <Text
              style={styles.quickActionLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              Reports
            </Text>
          </View>
        </TouchableOpacity>

        {/* Attendance Tab Switcher */}
        <TouchableOpacity
          style={styles.quickActionTile}
          activeOpacity={0.75}
          onPress={() => onNavigateToTab && onNavigateToTab('Attendance')}
        >
          <View style={styles.quickActionIconContainer}>
            <ClipboardText weight="duotone" size={26} color={theme.colors.mint} />
          </View>
          <View style={styles.quickActionLabelContainer}>
            <Text
              style={styles.quickActionLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              Attendance
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Academic Progress Badges */}
      <Text style={styles.sectionTitle}>Academic Progress</Text>
      <View style={styles.badgesRow}>

        {/* Passed Courses Badge */}
        <TouchableOpacity
          style={styles.badgeWrapper}
          onPress={() => showModal('passed')}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={[theme.colors.success, theme.colors.successDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.progressBadge}
          >
            <View style={styles.badgeTopRow}>
              <Text style={styles.badgeCount}>{passedCourses.length}</Text>
              <View style={styles.badgeIconContainer}>
                <Ionicons name="checkmark-circle" size={18} color={theme.colors.textPrimary} />
              </View>
            </View>
            <Text style={styles.badgeLabel} numberOfLines={1}>Passed Courses</Text>
          </LinearGradient>
        </TouchableOpacity>

        {/* Failed Courses Badge */}
        <TouchableOpacity
          style={styles.badgeWrapper}
          onPress={() => showModal('failed')}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={[theme.colors.error, theme.colors.errorDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.progressBadge}
          >
            <View style={styles.badgeTopRow}>
              <Text style={styles.badgeCount}>{failedCourses.length}</Text>
              <View style={styles.badgeIconContainer}>
                <Ionicons name="close-circle" size={18} color={theme.colors.textPrimary} />
              </View>
            </View>
            <Text style={styles.badgeLabel} numberOfLines={1}>Failed Courses</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* CPI/SPI Performance Chart */}
      <Text style={styles.sectionTitle}>Academic Performance Trend</Text>
      <View style={styles.chartCard}>
        <View style={styles.chartLegend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.colors.primary }]} />
            <Text style={styles.legendText}>CPI (Cumulative)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.colors.pink }]} />
            <Text style={styles.legendText}>SPI (Semester)</Text>
          </View>
        </View>

        <View style={styles.svgWrapper}>
          <Svg width={screenWidth} height={chartHeight}>
            <Defs>
              <SvgLinearGradient id="cpiGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={theme.colors.primary} stopOpacity={0.2} />
                <Stop offset="100%" stopColor={theme.colors.primary} stopOpacity={0.0} />
              </SvgLinearGradient>
            </Defs>

            {/* Grid Lines and Y-Axis labels */}
            {gridLines.map(val => (
              <G key={val}>
                <Line
                  x1={paddingLeft}
                  y1={getY(val)}
                  x2={screenWidth - paddingRight}
                  y2={getY(val)}
                  stroke={theme.colors.border}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <SvgText
                  x={paddingLeft - 8}
                  y={getY(val) + 4}
                  fill={theme.colors.textSecondary}
                  fontSize="10"
                  textAnchor="end"
                >
                  {val.toFixed(1)}
                </SvgText>
              </G>
            ))}

            {/* Area under CPI line */}
            {performance.length > 1 && (
              <Path
                d={`M ${pointsCPI[0].x} ${getY(minY)} L ${pointsCPI.map(p => `${p.x} ${p.y}`).join(' L ')} L ${pointsCPI[pointsCPI.length - 1].x} ${getY(minY)} Z`}
                fill="url(#cpiGrad)"
              />
            )}

            {/* SPI and CPI Polylines */}
            {performance.length > 1 && (
              <>
                <Polyline
                  points={spiPolylineString}
                  fill="none"
                  stroke={theme.colors.pink}
                  strokeWidth="2.5"
                  strokeDasharray="2 2"
                />
                <Polyline
                  points={cpiPolylineString}
                  fill="none"
                  stroke={theme.colors.primary}
                  strokeWidth="3.5"
                />
              </>
            )}

            {/* Data point markers */}
            {pointsSPI.map((p, i) => (
              <Circle
                key={`spi-dot-${i}`}
                cx={p.x}
                cy={p.y}
                r="4"
                fill={theme.colors.pink}
              />
            ))}
            {pointsCPI.map((p, i) => (
              <Circle
                key={`cpi-dot-${i}`}
                cx={p.x}
                cy={p.y}
                r="5"
                fill={theme.colors.primary}
                stroke={theme.colors.background}
                strokeWidth="1.5"
              />
            ))}

            {/* X-Axis labels (Semester codes) */}
            {performance.map((p, i) => {
              // Simplify semester codes (e.g. "2024-2025-1" -> "Sem 1")
              const semLabel = p.sem.split('-').slice(-1)[0] === '1' ? 'Odd' : p.sem.split('-').slice(-1)[0] === '2' ? 'Even' : 'Sum';
              const yearLabel = p.sem.split('-')[0].slice(2) + '-' + p.sem.split('-')[1].slice(2);
              return (
                <G key={`x-lbl-${i}`}>
                  <SvgText
                    x={getX(i, performance.length)}
                    y={chartHeight - 14}
                    fill={theme.colors.textPrimary}
                    fontSize="10"
                    textAnchor="middle"
                    fontWeight="500"
                  >
                    {semLabel}
                  </SvgText>
                  <SvgText
                    x={getX(i, performance.length)}
                    y={chartHeight - 2}
                    fill={theme.colors.textSecondary}
                    fontSize="8"
                    textAnchor="middle"
                  >
                    {yearLabel}
                  </SvgText>
                </G>
              );
            })}
          </Svg>
        </View>
      </View>

      {/* Academic Courses Details Modal */}
      <Modal
        visible={modalVisible}
        animationType="none"
        transparent={true}
        onRequestClose={handleDismissModal}
        statusBarTranslucent={true}
      >
        <View style={styles.modalOverlay}>
          {/* Animated Backdrop: Fades in on the spot */}
          <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
            <TouchableOpacity
              style={styles.modalDismiss}
              activeOpacity={1}
              onPress={handleDismissModal}
            />
          </Animated.View>

          <Animated.View
            style={[
              styles.modalContent,
              { transform: [{ translateY: slideAnim }] }
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {modalType === 'passed' ? 'Passed Courses' : 'Failed Courses'}
              </Text>
              <TouchableOpacity style={styles.closeBtn} onPress={handleDismissModal}>
                <Ionicons name="close" size={24} color={theme.colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={modalType === 'passed' ? passedCourses : failedCourses}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <View style={styles.courseItem}>
                  <Ionicons
                    name={modalType === 'passed' ? 'checkmark-circle' : 'alert-circle'}
                    size={20}
                    color={modalType === 'passed' ? theme.colors.success : theme.colors.error}
                  />
                  <Text style={styles.courseText}>{item}</Text>
                </View>
              )}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No courses in this category.</Text>
              }
              contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(24, insets.bottom + 16) }]}
            />
          </Animated.View>
        </View>
      </Modal>

      {/* Digital Student ID Card Modal */}
      <StudentIdCardModal
        visible={idCardVisible}
        profileData={profileData}
        onClose={() => setIdCardVisible(false)}
        onRefreshProfile={onRefresh}
        refreshing={refreshing}
      />

    </ScrollView>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  scrollContent: {
    padding: Theme.spacing.padding,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  loadingLogo: {
    width: 60,
    height: 60,
    marginBottom: 20,
  },
  loadingText: {
    color: Theme.colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  profileCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    padding: Theme.spacing.padding,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
    marginBottom: Theme.spacing.gap * 1.5,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Theme.isDark ? 0.25 : 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  avatarContainer: {
    width: 80,
    height: 80,
    borderRadius: Theme.radii.avatar,
    backgroundColor: Theme.colors.background,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: Theme.colors.primary,
  },
  avatar: {
    width: '100%',
    height: '100%',
  },
  profileDetails: {
    marginLeft: 16,
    flex: 1,
  },
  profileName: {
    color: Theme.colors.textPrimary,
    fontSize: 20,
    fontWeight: 'bold',
  },
  profileMeta: {
    color: Theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  badgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  cpiBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Theme.radii.pill,
  },
  cpiBadgeText: {
    color: Theme.colors.textPrimary,
    fontSize: 11,
    fontWeight: 'bold',
  },
  idCardHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.primary, 0.16),
    borderWidth: 1,
    borderColor: Theme.colors.primaryBorder,
  },
  idCardHintText: {
    color: Theme.colors.lavender,
    fontSize: 11,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: Theme.colors.textPrimary,
    marginBottom: Theme.spacing.gap,
  },
  quickAccessGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Theme.spacing.gap * 1.5,
    paddingTop: 4,
    gap: 8,
  },
  quickActionTile: {
    flex: 1,
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.widget,
    paddingTop: 9,
    paddingBottom: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
    minHeight: 68,
    position: 'relative',
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  quickActionIconContainer: {
    width: 30,
    height: 30,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 3,
  },
  quickActionLabelContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  quickActionLabel: {
    color: Theme.colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 14,
  },
  soonPill: {
    position: 'absolute',
    top: -5,
    right: -3,
    backgroundColor: Theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Theme.colors.surfaceBorderRaised,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: Theme.radii.sm,
    zIndex: 10,
    elevation: 3,
  },
  soonPillText: {
    color: Theme.colors.textPrimary,
    fontSize: 8,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  badgesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Theme.spacing.gap * 1.5,
  },
  badgeWrapper: {
    width: '48%',
    borderRadius: Theme.radii.widget,
    overflow: 'hidden',
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Theme.isDark ? 0.25 : 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  progressBadge: {
    width: '100%',
    borderRadius: Theme.radii.widget,
    paddingVertical: 12,
    paddingHorizontal: 14,
    justifyContent: 'space-between',
  },
  badgeTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  badgeIconContainer: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.borderGlass,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeCount: {
    color: Theme.colors.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  badgeLabel: {
    color: withAlpha(Theme.colors.textPrimary, 0.95),
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  chartCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    paddingVertical: Theme.spacing.padding,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Theme.isDark ? 0.25 : 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  chartLegend: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: Theme.spacing.gap,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: Theme.radii.sm,
    marginRight: 6,
  },
  legendText: {
    color: Theme.colors.textSecondary,
    fontSize: 11,
  },
  svgWrapper: {
    alignItems: 'center',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Theme.colors.overlay,
  },
  modalDismiss: {
    flex: 1,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: Theme.radii.xs,
    backgroundColor: Theme.colors.border,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalContent: {
    width: '100%',
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: Theme.radii.card,
    borderTopRightRadius: Theme.radii.card,
    borderBottomLeftRadius: Theme.radii.none,
    borderBottomRightRadius: Theme.radii.none,
    maxHeight: '60%',
    minHeight: '40%',
    paddingHorizontal: Theme.spacing.padding,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Theme.spacing.gap,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: Theme.colors.textPrimary,
  },
  closeBtn: {
    padding: 4,
  },
  listContent: {
    paddingBottom: 20,
  },
  courseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  courseText: {
    color: Theme.colors.textPrimary,
    fontSize: 14,
    marginLeft: 12,
    fontWeight: '500',
  },
  emptyText: {
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 40,
    fontSize: 14,
  },
});
