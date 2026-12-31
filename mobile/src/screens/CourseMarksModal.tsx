import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Animated,
  Dimensions,
} from 'react-native';
import { ChartBar, X, ArrowsClockwise, WifiSlash, ClipboardText } from 'phosphor-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { CacheService, CourseMarksData } from '../services/CacheService';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

interface CourseMarksModalProps {
  visible: boolean;
  courseCode: string;
  courseTitle: string;
  onClose: () => void;
  onRefreshMarks?: (courseCode: string) => Promise<CourseMarksData | void>;
}

function formatLastUpdated(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function CourseMarksModal({
  visible,
  courseCode,
  courseTitle,
  onClose,
  onRefreshMarks,
}: CourseMarksModalProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [internalVisible, setInternalVisible] = useState(visible);
  const [marksData, setMarksData] = useState<CourseMarksData | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const activeCodeRef = useRef<string>('');
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  const fetchLatestMarks = async (code: string, hasCache: boolean) => {
    if (!onRefreshMarks) return;
    if (hasCache) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setOfflineError(null);

    try {
      const fresh = await onRefreshMarks(code);
      if (activeCodeRef.current !== code) return;
      if (fresh) {
        setMarksData(fresh);
      }
    } catch (e: any) {
      if (activeCodeRef.current !== code) return;
      setOfflineError(
        e?.message || 'Connect to campus network to fetch latest marks.'
      );
    } finally {
      if (activeCodeRef.current === code) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    if (visible && courseCode) {
      activeCodeRef.current = courseCode;
      setInternalVisible(true);
      setMarksData(null);
      setOfflineError(null);
      setLoading(true);
      setRefreshing(false);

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

      (async () => {
        const cached = await CacheService.getCachedCourseMarks(courseCode);
        if (activeCodeRef.current !== courseCode) return;
        const hasCache = !!(cached && cached.components.length > 0);
        if (hasCache) {
          setMarksData(cached);
          setLoading(false);
        }
        await fetchLatestMarks(courseCode, hasCache);
      })();
    } else if (!visible && internalVisible) {
      activeCodeRef.current = '';
      handleDismiss();
    }
  }, [visible, courseCode]);

  const handleDismiss = () => {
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
      setInternalVisible(false);
      onClose();
    });
  };

  if (!courseCode || !internalVisible) return null;

  const components = marksData?.components || [];
  const hasComponents = components.length > 0;
  const lastUpdatedLabel = formatLastUpdated(marksData?.lastUpdated);

  return (
    <Modal
      visible={internalVisible}
      animationType="none"
      transparent={true}
      onRequestClose={handleDismiss}
      statusBarTranslucent={true}
    >
      <View style={styles.modalOverlay}>
        {/* Animated Backdrop: Fades In / Out smoothly on the spot */}
        <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
          <TouchableOpacity
            style={styles.modalDismiss}
            activeOpacity={1}
            onPress={handleDismiss}
          />
        </Animated.View>

        {/* Animated Modal Sheet: Slides up from bottom */}
        <Animated.View
          style={[
            styles.modalContainer,
            {
              paddingBottom: Math.max(16, insets.bottom + 8),
              transform: [{ translateY: slideAnim }],
            }
          ]}
        >
          {/* Top Drag Handle */}
          <View style={styles.sheetHandle} />

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBadge}>
                <ChartBar weight="duotone" size={20} color={theme.colors.primary} />
              </View>
              <View>
                <Text style={styles.courseCodeText}>{courseCode}</Text>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  Course Evaluation & Marks
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={handleDismiss} activeOpacity={0.7}>
              <X weight="bold" size={18} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Course Title Preview */}
          <Text style={styles.courseTitleText}>{courseTitle}</Text>

          {loading && !hasComponents ? (
            <View style={styles.placeholderCard}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text style={styles.placeholderTitle}>Fetching Marks</Text>
              <Text style={styles.placeholderSubtitle}>
                Checking Shiksha spreadsheet for {courseCode}...
              </Text>
            </View>
          ) : hasComponents ? (
            <ScrollView
              style={styles.scrollList}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.componentsCard}>
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.componentsCardTitle}>Uploaded Scores</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {refreshing && (
                      <ActivityIndicator size="small" color={theme.colors.primary} />
                    )}
                    {!!lastUpdatedLabel && (
                      <Text style={styles.lastUpdatedText}>
                        Updated {lastUpdatedLabel}
                      </Text>
                    )}
                  </View>
                </View>

                {offlineError && (
                  <View style={styles.offlineBanner}>
                    <WifiSlash size={14} color={theme.colors.warning} style={{ marginRight: 6 }} />
                    <Text style={styles.offlineBannerText}>
                      Offline — showing cached marks
                    </Text>
                  </View>
                )}

                {components.map((item, idx) => (
                  <View
                    key={`${item.componentName}_${idx}`}
                    style={[
                      styles.componentRow,
                      idx < components.length - 1 && styles.componentRowBorder,
                    ]}
                  >
                    <View style={styles.componentLeft}>
                      <Text style={styles.componentName}>{item.componentName}</Text>
                      {!!item.remarks && (
                        <Text style={styles.componentWeightage}>{item.remarks}</Text>
                      )}
                    </View>
                    <View style={styles.componentRight}>
                      <Text style={styles.componentScore}>{item.value}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          ) : offlineError ? (
            <View style={styles.placeholderCard}>
              <WifiSlash weight="duotone" size={40} color={theme.colors.warning} />
              <Text style={styles.placeholderTitle}>Campus Network Required</Text>
              <Text style={styles.placeholderSubtitle}>{offlineError}</Text>
            </View>
          ) : (
            <View style={styles.placeholderCard}>
              <ClipboardText weight="duotone" size={42} color={theme.colors.primary} />
              <Text style={styles.placeholderTitle}>No Marks Uploaded Yet</Text>
              <Text style={styles.placeholderSubtitle}>
                {marksData?.emptyMessage ||
                  `Your instructor hasn't uploaded evaluation marks for ${courseCode} on Shiksha yet.`}
              </Text>
            </View>
          )}

          {/* Full-width Refresh Button */}
          {onRefreshMarks && (
            <TouchableOpacity
              style={[styles.refreshBtn, (loading || refreshing) && { opacity: 0.6 }]}
              onPress={() => fetchLatestMarks(courseCode, hasComponents)}
              disabled={loading || refreshing}
              activeOpacity={0.8}
            >
              <ArrowsClockwise
                weight="bold"
                size={16}
                color={theme.colors.primary}
                style={{ marginRight: 6 }}
              />
              <Text style={styles.refreshBtnText}>
                {refreshing || loading ? 'Refreshing...' : offlineError && !hasComponents ? 'Retry' : 'Refresh Marks'}
              </Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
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
  modalContainer: {
    width: '100%',
    maxHeight: '85%',
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: Theme.radii.card,
    borderTopRightRadius: Theme.radii.card,
    borderBottomLeftRadius: Theme.radii.none,
    borderBottomRightRadius: Theme.radii.none,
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
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: Theme.radii.icon,
    backgroundColor: Theme.colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  courseCodeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.primary,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: Theme.colors.textPrimary,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  courseTitleText: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
    marginBottom: 14,
  },
  scrollList: {
    maxHeight: 340,
    marginBottom: 12,
  },
  scrollContent: {
    paddingBottom: 0,
  },
  componentsCard: {
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.widget,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    marginBottom: 0,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  componentsCardTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: Theme.colors.textPrimary,
  },
  lastUpdatedText: {
    fontSize: 11,
    color: Theme.colors.textSecondary,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: withAlpha(Theme.colors.warning, 0.12),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.warning, 0.3),
    borderRadius: Theme.radii.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
  },
  offlineBannerText: {
    fontSize: 12,
    color: Theme.colors.warning,
    fontWeight: '600',
  },
  componentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  componentRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.borderSubtle,
  },
  componentLeft: {
    flex: 1,
    marginRight: 10,
  },
  componentName: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    marginBottom: 2,
  },
  componentWeightage: {
    fontSize: 12,
    color: Theme.colors.lavender,
  },
  componentRight: {
    alignItems: 'flex-end',
  },
  componentScore: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginBottom: 2,
  },
  scorePill: {
    backgroundColor: Theme.colors.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Theme.radii.xs,
  },
  scorePillText: {
    fontSize: 10,
    color: Theme.colors.textSecondary,
    fontWeight: '600',
  },
  placeholderCard: {
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.widget,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
    marginBottom: 12,
  },
  placeholderTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: Theme.colors.textPrimary,
    marginTop: 10,
    marginBottom: 4,
  },
  placeholderSubtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
  },
  refreshBtn: {
    width: '100%',
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.primary, 0.2),
    borderWidth: 1,
    borderColor: Theme.colors.primary,
    borderRadius: Theme.radii.pill,
  },
  refreshBtnText: {
    color: Theme.colors.primary,
    fontSize: 14,
    fontWeight: 'bold',
  },
  wipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: withAlpha(Theme.colors.warning, 0.2),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.warning, 0.4),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.md,
    marginBottom: 4,
  },
  wipBadgeText: {
    color: Theme.colors.warningSoft,
    fontSize: 12,
    fontWeight: '700',
  },
});
