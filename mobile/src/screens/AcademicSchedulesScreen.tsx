import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import {
  AcademicDocsService,
  AcademicDoc,
  DocCategory,
} from '../services/AcademicDocsService';
import { TimetableIcon } from '../components/icons/TimetableIcon';
import FreeRoomsModal from './FreeRoomsModal';

interface AcademicSchedulesScreenProps {
  onBack: () => void;
}

type FilterCategory = 'ALL' | DocCategory;

const CATEGORY_TABS: { key: FilterCategory; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'ALL', label: 'All', icon: 'documents-outline' },
  { key: 'CALENDAR', label: 'Calendars', icon: 'calendar-outline' },
  { key: 'TIMETABLE', label: 'Timetable', icon: 'time-outline' },
  { key: 'EXAM', label: 'Exams', icon: 'newspaper-outline' },
  { key: 'HOLIDAYS', label: 'Holidays', icon: 'sunny-outline' },
];

export default function AcademicSchedulesScreen({ onBack }: AcademicSchedulesScreenProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [docs, setDocs] = useState<AcademicDoc[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [isRevalidating, setIsRevalidating] = useState(false);
  const [activeOpeningId, setActiveOpeningId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [freeRoomsVisible, setFreeRoomsVisible] = useState(false);
  const [explorerTab, setExplorerTab] = useState<'classes' | 'rooms'>('classes');
  const [htmlViewer, setHtmlViewer] = useState<{ title: string; html: string; url: string } | null>(null);

  const loadDocs = useCallback(async () => {
    try {
      const items = await AcademicDocsService.getAcademicDocs();
      setDocs(items);
    } catch (e) {
      console.warn('Failed to load academic documents:', e);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleRevalidate = async (showToast = true) => {
    if (isRevalidating) return;
    setIsRevalidating(true);
    try {
      const { docs: refreshed, updatedCount, failedCount } = await AcademicDocsService.revalidateAllSchedules();
      setDocs(refreshed);
      if (showToast) {
        if (failedCount > 0 && failedCount === refreshed.length) {
          Alert.alert(
            'Could Not Check',
            'Could not reach the DOAA server to check for updates. Your downloaded copies are still available.'
          );
        } else if (failedCount > 0) {
          Alert.alert(
            'Partly Checked',
            `${failedCount} of ${refreshed.length} documents could not be checked.` +
              (updatedCount > 0 ? ` ${updatedCount} updated document(s) will download when you open them.` : '')
          );
        } else if (updatedCount > 0) {
          Alert.alert(
            'Schedules Updated 📅',
            `${updatedCount} schedule document(s) have been updated on the DOAA server. The latest version will download when you open it.`
          );
        } else {
          Alert.alert(
            'Up to Date ✅',
            'All academic calendars and examination schedules are up to date with the DOAA portal.'
          );
        }
      }
    } catch (e) {
      console.warn('Revalidation check error:', e);
      if (showToast) {
        Alert.alert('Network Notice', 'Could not reach DOAA server to check for updates. Showing cached copies.');
      }
    } finally {
      setIsRevalidating(false);
      setRefreshing(false);
    }
  };

  const handlePullRefresh = () => {
    setRefreshing(true);
    handleRevalidate(true);
  };

  const handleOpenDoc = async (item: AcademicDoc) => {
    if (activeOpeningId) return; // Prevent concurrent taps
    setActiveOpeningId(item.id);
    setDownloadProgress(0);

    try {
      if (item.format === 'html') {
        const { html, url } = await AcademicDocsService.loadHtmlDocContent(item.id, (fraction) => {
          setDownloadProgress(fraction);
        });
        setHtmlViewer({ title: item.title, html, url });
      } else {
        await AcademicDocsService.openDoc(item.id, (fraction) => {
          setDownloadProgress(fraction);
        });
      }
      // Refresh local cache indicators
      await loadDocs();
    } catch (err: any) {
      console.warn('Error opening document:', err);
      Alert.alert(
        'Could Not Open Document',
        err?.message || 'Failed to download or open the document. Please check your internet connection and try again.'
      );
    } finally {
      setActiveOpeningId(null);
      setDownloadProgress(0);
    }
  };

  const filteredDocs = docs.filter((doc) => {
    if (selectedCategory === 'ALL') return true;
    return doc.category === selectedCategory;
  });

  const getCategoryColor = (category: DocCategory) => {
    switch (category) {
      case 'CALENDAR':
        return theme.colors.primary;
      case 'TIMETABLE':
        return theme.colors.mint;
      case 'EXAM':
        return theme.colors.pink;
      case 'HOLIDAYS':
        return theme.colors.lavender;
      default:
        return theme.colors.surfaceLight;
    }
  };

  const getCategoryIcon = (category: DocCategory): keyof typeof Ionicons.glyphMap => {
    switch (category) {
      case 'CALENDAR':
        return 'calendar';
      case 'TIMETABLE':
        return 'time';
      case 'EXAM':
        return 'newspaper';
      case 'HOLIDAYS':
        return 'sunny';
      default:
        return 'document-text';
    }
  };

  const renderDocCard = ({ item }: { item: AcademicDoc }) => {
    const isOpeningThis = activeOpeningId === item.id;
    const catColor = getCategoryColor(item.category);
    const catIcon = getCategoryIcon(item.category);

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() => handleOpenDoc(item)}
        disabled={isOpeningThis}
      >
        <View style={styles.cardContent}>
          {/* Left Icon */}
          <View style={styles.iconContainer}>
            {item.category === 'TIMETABLE' ? (
              <TimetableIcon size={26} color={catColor} />
            ) : (
              <Ionicons name={catIcon} size={24} color={catColor} />
            )}
          </View>

          {/* Minimal Title & Meta */}
          <View style={styles.textContainer}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.cardMetaText}>
              {item.format === 'html'
                ? item.isCached
                  ? `Interactive HTML • ${item.fileSizeFormatted || 'Cached'}`
                  : 'Interactive HTML Schedule'
                : item.isCached
                  ? `PDF • ${item.fileSizeFormatted || 'Cached'}`
                  : 'PDF Document'}
            </Text>
          </View>

          {/* Right Status / Progress Indicator */}
          <View style={styles.actionContainer}>
            {isOpeningThis ? (
              <View style={styles.progressWrap}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                {downloadProgress > 0 && downloadProgress < 1 && (
                  <Text style={styles.progressText}>{Math.round(downloadProgress * 100)}%</Text>
                )}
              </View>
            ) : item.isCached ? (
              <View style={styles.cachedBadge}>
                <Ionicons name="checkmark-circle" size={18} color={theme.colors.mint} />
              </View>
            ) : (
              <View style={styles.openArrow}>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
              </View>
            )}
          </View>
        </View>

        {item.category === 'TIMETABLE' && item.format === 'html' && (
          <View style={styles.timetableActionsRow}>
            <TouchableOpacity
              style={styles.findClassesInlinePill}
              onPress={(e) => {
                e.stopPropagation();
                setExplorerTab('classes');
                setFreeRoomsVisible(true);
              }}
              activeOpacity={0.75}
            >
              <Ionicons name="search-outline" size={13} color={theme.colors.lavender} />
              <Text style={styles.findClassesInlineText} numberOfLines={1}>
                Find Classes
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.freeRoomsInlinePill}
              onPress={(e) => {
                e.stopPropagation();
                setExplorerTab('rooms');
                setFreeRoomsVisible(true);
              }}
              activeOpacity={0.75}
            >
              <Ionicons name="business-outline" size={13} color={theme.colors.mint} />
              <Text style={styles.freeRoomsInlineText} numberOfLines={1}>
                Free Rooms
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Top Header Bar */}
      <View style={styles.headerBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Academic Schedules</Text>

        <TouchableOpacity
          style={styles.refreshHeaderBtn}
          onPress={() => handleRevalidate(true)}
          disabled={isRevalidating}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          {isRevalidating ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <Ionicons name="refresh" size={22} color={theme.colors.primary} />
          )}
        </TouchableOpacity>
      </View>

      {/* Category Filter Chips */}
      <View style={styles.tabsContainer}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CATEGORY_TABS}
          keyExtractor={(t) => t.key}
          contentContainerStyle={styles.tabsScrollContent}
          renderItem={({ item }) => {
            const isSelected = selectedCategory === item.key;
            return (
              <TouchableOpacity
                style={[
                  styles.tabChip,
                  isSelected && styles.tabChipActive,
                ]}
                onPress={() => setSelectedCategory(item.key)}
              >
                {item.key === 'TIMETABLE' ? (
                  <TimetableIcon
                    size={17}
                    color={isSelected ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
                    style={styles.tabIcon}
                  />
                ) : (
                  <Ionicons
                    name={item.icon}
                    size={15}
                    color={isSelected ? (theme.isDark ? theme.colors.textDark : theme.colors.onPrimary) : theme.colors.textSecondary}
                    style={styles.tabIcon}
                  />
                )}
                <Text
                  style={[
                    styles.tabChipText,
                    isSelected && styles.tabChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Documents List */}
      <FlatList
        data={filteredDocs}
        keyExtractor={(item) => item.id}
        renderItem={renderDocCard}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handlePullRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.surface}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="folder-open-outline" size={48} color={theme.colors.textSecondary} />
            <Text style={styles.emptyText}>No documents found for this category.</Text>
          </View>
        }
      />

      {/* Offline Interactive HTML Timetable Viewer */}
      <Modal
        visible={!!htmlViewer}
        animationType="slide"
        onRequestClose={() => setHtmlViewer(null)}
        statusBarTranslucent={false}
      >
        <View style={[styles.htmlModalContainer, { paddingTop: insets.top }]}>
          <View style={styles.headerBar}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setHtmlViewer(null)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={24} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.htmlModalTitle} numberOfLines={1}>
              {htmlViewer?.title || 'Class Timetable'}
            </Text>
            <TouchableOpacity
              style={styles.refreshHeaderBtn}
              onPress={() => {
                if (htmlViewer?.url) {
                  Linking.openURL(htmlViewer.url).catch(() => {});
                }
              }}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="open-outline" size={20} color={theme.colors.primary} />
            </TouchableOpacity>
          </View>
          {htmlViewer && (
            <WebView
              originWhitelist={['*']}
              source={{ html: htmlViewer.html, baseUrl: 'https://www.iiserb.ac.in/' }}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              scalesPageToFit={true}
              style={{ flex: 1, backgroundColor: theme.colors.surfaceLight }}
            />
          )}
        </View>
      </Modal>

      {/* Find Classes & Free Rooms Modal */}
      <FreeRoomsModal
        visible={freeRoomsVisible}
        initialTab={explorerTab}
        onClose={() => setFreeRoomsVisible(false)}
      />
    </View>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.borderSubtle,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: Theme.radii.icon,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.05),
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    letterSpacing: 0.2,
  },
  refreshHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: Theme.radii.icon,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.05),
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabsContainer: {
    marginVertical: 10,
  },
  tabsScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
    borderWidth: 1,
    borderColor: Theme.colors.borderSubtle,
  },
  tabChipActive: {
    backgroundColor: Theme.colors.lavender,
    borderColor: Theme.colors.lavender,
  },
  tabIcon: {
    marginRight: 6,
  },
  tabChipText: {
    color: Theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  tabChipTextActive: {
    color: Theme.isDark ? Theme.colors.textDark : Theme.colors.onPrimary,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 12,
  },
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Theme.isDark ? 0.25 : 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  iconContainer: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  textContainer: {
    flex: 1,
    marginRight: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    lineHeight: 20,
    marginBottom: 4,
  },
  cardMetaText: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    fontWeight: '500',
  },
  actionContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressText: {
    fontSize: 10,
    color: Theme.colors.primary,
    fontWeight: '600',
    marginTop: 2,
  },
  cachedBadge: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.mintSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  openArrow: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.05),
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 12,
  },
  emptyText: {
    color: Theme.colors.textSecondary,
    fontSize: 14,
  },
  timetableActionsRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  findClassesInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.primary, 0.16),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.4),
  },
  findClassesInlineText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.lavender,
  },
  freeRoomsInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.mint, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.mint, 0.35),
  },
  freeRoomsInlineText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.mint,
  },
  htmlModalContainer: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  htmlModalTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    paddingHorizontal: 8,
  },
});
