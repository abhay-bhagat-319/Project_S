import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Dimensions,
  Platform,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { CourseDetail } from '../services/CacheService';
import { TimetableIcon } from '../components/icons/TimetableIcon';
import { HtmlParser } from '../utils/htmlParser';

interface CourseDetailModalProps {
  visible: boolean;
  courseDetail: CourseDetail | null;
  onClose: () => void;
}

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

export default function CourseDetailModal({
  visible,
  courseDetail,
  onClose,
}: CourseDetailModalProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [internalVisible, setInternalVisible] = useState(visible);
  const activeDetailRef = useRef(courseDetail);
  if (courseDetail) {
    activeDetailRef.current = courseDetail;
  }
  const rawDetail = courseDetail || activeDetailRef.current;
  const detail = useMemo(() => {
    if (!rawDetail) return null;
    return {
      ...rawDetail,
      courseTitle: HtmlParser.stripHtml(rawDetail.courseTitle),
      instructors: HtmlParser.stripHtml(rawDetail.instructors),
      tutors: HtmlParser.stripHtml(rawDetail.tutors),
      teachingAssistants: HtmlParser.stripHtml(rawDetail.teachingAssistants),
      prerequisites: HtmlParser.stripHtml(rawDetail.prerequisites),
      otherPrerequisites: HtmlParser.stripHtml(rawDetail.otherPrerequisites),
      content: HtmlParser.stripHtml(rawDetail.content),
      contentPoints: HtmlParser.parseListItems(rawDetail.content),
      remark: HtmlParser.stripHtml(rawDetail.remark),
      learningObjectives: HtmlParser.parseListItems(rawDetail.learningObjectives),
      textBooks: HtmlParser.parseListItems(rawDetail.textBooks),
      referenceBooks: HtmlParser.parseListItems(rawDetail.referenceBooks),
    };
  }, [rawDetail]);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (visible && courseDetail) {
      setInternalVisible(true);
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
    } else if (!visible && internalVisible) {
      handleDismiss();
    }
  }, [visible, !!courseDetail]);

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

  if (!detail || !internalVisible) return null;

  const hasAnySyllabusDetails = Boolean(
    detail.prerequisites ||
    detail.otherPrerequisites ||
    (detail.learningObjectives && detail.learningObjectives.length > 0) ||
    (detail.contentPoints && detail.contentPoints.length > 0) ||
    detail.content ||
    (detail.textBooks && detail.textBooks.length > 0) ||
    (detail.referenceBooks && detail.referenceBooks.length > 0) ||
    detail.remark
  );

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
          <Pressable style={styles.backdropPressable} onPress={handleDismiss} />
        </Animated.View>

        {/* Animated Modal Sheet: Slides up from bottom */}
        <Animated.View
          style={[
            styles.modalContainer,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          {/* Top Drag Handle */}
          <View style={styles.dragHandleWrapper}>
            <View style={styles.dragIndicator} />
          </View>

          {/* Modal Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleContainer}>
              <View style={styles.badgeRow}>
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>{detail.courseCode}</Text>
                </View>
                <View style={styles.metaBadge}>
                  <Ionicons name="ribbon-outline" size={12} color={theme.colors.primary} />
                  <Text style={styles.metaBadgeText}>
                    {detail.credits ? `${detail.credits} Credits` : 'N/A Credits'}
                  </Text>
                </View>
                <View style={styles.metaBadge}>
                  <TimetableIcon size={14} color={theme.colors.lavender} />
                  <Text style={styles.metaBadgeText}>
                    {detail.slot && detail.slot !== 'N/A' ? `Slot ${detail.slot}` : 'Slot N/A'}
                  </Text>
                </View>
              </View>
              <Text style={styles.titleText}>{detail.courseTitle}</Text>
            </View>

            <TouchableOpacity style={styles.closeBtn} onPress={handleDismiss} activeOpacity={0.7}>
              <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Modal Content Scroll Area */}
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(32, insets.bottom + 24) }
            ]}
            showsVerticalScrollIndicator={true}
            bounces={true}
          >
            {/* Faculty & Staff Section */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="people-outline" size={18} color={theme.colors.primary} />
                <Text style={styles.sectionTitle}>Instructional Staff</Text>
              </View>

              <View style={styles.staffRow}>
                <Text style={styles.staffLabel}>Instructor(s):</Text>
                <Text style={styles.staffValue}>{detail.instructors || 'Not Assigned'}</Text>
              </View>

              {detail.tutors ? (
                <View style={styles.staffRow}>
                  <Text style={styles.staffLabel}>Tutor(s):</Text>
                  <Text style={styles.staffValue}>{detail.tutors}</Text>
                </View>
              ) : null}

              {detail.teachingAssistants ? (
                <View style={styles.staffRow}>
                  <Text style={styles.staffLabel}>Teaching Assistants:</Text>
                  <Text style={styles.staffValue}>{detail.teachingAssistants}</Text>
                </View>
              ) : null}
            </View>

            {/* Prerequisites Section */}
            {detail.prerequisites || detail.otherPrerequisites ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="git-branch-outline" size={18} color={theme.colors.lavender} />
                  <Text style={styles.sectionTitle}>Prerequisites</Text>
                </View>
                {detail.prerequisites ? (
                  <Text style={styles.bodyText}>{detail.prerequisites}</Text>
                ) : null}
                {detail.otherPrerequisites ? (
                  <Text style={[styles.bodyText, { marginTop: 6 }]}>
                    {detail.otherPrerequisites}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Learning Objectives Section */}
            {detail.learningObjectives && detail.learningObjectives.length > 0 ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="checkbox-outline" size={18} color={theme.colors.mint} />
                  <Text style={styles.sectionTitle}>Learning Objectives</Text>
                </View>
                {detail.learningObjectives.map((obj, idx) => (
                  <View key={`obj-${idx}`} style={styles.bulletItem}>
                    <View style={styles.bulletDot} />
                    <Text style={styles.bulletText}>{obj.replace(/^[•\-\*]\s*/, '')}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Syllabus / Course Content Section */}
            {detail.contentPoints && detail.contentPoints.length > 0 ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="document-text-outline" size={18} color={theme.colors.pink} />
                  <Text style={styles.sectionTitle}>Course Syllabus & Content</Text>
                </View>
                {detail.contentPoints.length === 1 && !detail.contentPoints[0].startsWith('•') && !/^\d+[\.\)]/.test(detail.contentPoints[0]) ? (
                  <Text style={styles.bodyText}>{detail.contentPoints[0]}</Text>
                ) : (
                  detail.contentPoints.map((point, idx) => (
                    <View key={`content-${idx}`} style={styles.bulletItem}>
                      <View style={[styles.bulletDot, { backgroundColor: theme.colors.pink }]} />
                      <Text style={styles.bulletText}>{point.replace(/^[•\-\*]\s*/, '')}</Text>
                    </View>
                  ))
                )}
              </View>
            ) : null}

            {/* Textbooks & References Section */}
            {detail.textBooks && detail.textBooks.length > 0 ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="library-outline" size={18} color={theme.colors.lavender} />
                  <Text style={styles.sectionTitle}>Prescribed Textbooks</Text>
                </View>
                {detail.textBooks.map((book, idx) => (
                  <View key={`tb-${idx}`} style={styles.bookItem}>
                    <Ionicons name="book-outline" size={15} color={theme.colors.primary} style={{ marginTop: 2, marginRight: 8 }} />
                    <Text style={styles.bookText}>{book}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {detail.referenceBooks && detail.referenceBooks.length > 0 ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="bookmarks-outline" size={18} color={theme.colors.lavender} />
                  <Text style={styles.sectionTitle}>Reference Books</Text>
                </View>
                {detail.referenceBooks.map((refBook, idx) => (
                  <View key={`rb-${idx}`} style={styles.bookItem}>
                    <Ionicons name="bookmark-outline" size={15} color={theme.colors.textSecondary} style={{ marginTop: 2, marginRight: 8 }} />
                    <Text style={styles.bookText}>{refBook}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Remarks (if present) */}
            {detail.remark ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="information-circle-outline" size={18} color={theme.colors.textSecondary} />
                  <Text style={styles.sectionTitle}>Remarks</Text>
                </View>
                <Text style={styles.bodyText}>{detail.remark}</Text>
              </View>
            ) : null}

            {/* Empty State Banner when no syllabus details are uploaded on portal */}
            {!hasAnySyllabusDetails && (
              <View style={styles.emptyStateCard}>
                <Ionicons
                  name="document-text-outline"
                  size={28}
                  color={theme.colors.textSecondary}
                  style={styles.emptyStateIcon}
                />
                <Text style={styles.emptyStateTitle}>No Syllabus Details</Text>
                <Text style={styles.emptyStateText}>
                  No additional syllabus, objectives, or textbooks were published on the Shiksha portal for this course.
                </Text>
              </View>
            )}
          </ScrollView>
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
  backdropPressable: {
    flex: 1,
  },
  modalContainer: {
    width: '100%',
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: Theme.radii.card,
    borderTopRightRadius: Theme.radii.card,
    borderBottomLeftRadius: Theme.radii.none,
    borderBottomRightRadius: Theme.radii.none,
    maxHeight: SCREEN_HEIGHT * 0.85,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: Theme.colors.border,
    paddingTop: 4,
  },
  dragHandleWrapper: {
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragIndicator: {
    width: 44,
    height: 4,
    borderRadius: Theme.radii.xs,
    backgroundColor: Theme.colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: Theme.spacing.padding,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  headerTitleContainer: {
    flex: 1,
    paddingRight: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    flexWrap: 'wrap',
    gap: 6,
  },
  codeBadge: {
    backgroundColor: Theme.colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Theme.radii.pill,
  },
  codeBadgeText: {
    color: Theme.colors.onPrimary,
    fontWeight: 'bold',
    fontSize: 12,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Theme.radii.pill,
    gap: 4,
  },
  metaBadgeText: {
    color: Theme.colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  titleText: {
    fontSize: 18,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    lineHeight: 23,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollArea: {
    flexGrow: 1,
  },
  scrollContent: {
    padding: Theme.spacing.padding,
    paddingBottom: 56,
    gap: 12,
  },
  sectionCard: {
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.widget,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  staffRow: {
    marginBottom: 6,
  },
  staffLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  staffValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    marginTop: 2,
  },
  bodyText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: Theme.colors.textPrimary,
  },
  bulletItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: Theme.radii.xs,
    backgroundColor: Theme.colors.primary,
    marginTop: 7,
    marginRight: 10,
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: Theme.colors.textPrimary,
  },
  bookItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  bookText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: Theme.colors.textPrimary,
  },
  emptyStateCard: {
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.widget,
    padding: 24,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  emptyStateIcon: {
    marginBottom: 10,
    opacity: 0.7,
  },
  emptyStateTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyStateText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
  },
});
