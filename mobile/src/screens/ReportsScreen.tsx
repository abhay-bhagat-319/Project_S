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
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ReportsService } from '../services/ReportsService';
import { ReportItem } from '../services/CacheService';

interface ReportsScreenProps {
  onBack: () => void;
  onRefreshPortal?: () => Promise<void>;
  isSyncing?: boolean;
}

export default function ReportsScreen({
  onBack,
  onRefreshPortal,
  isSyncing = false,
}: ReportsScreenProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeOpeningId, setActiveOpeningId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);

  const loadReports = useCallback(async () => {
    try {
      const items = await ReportsService.getReports();
      setReports(items);
    } catch (e) {
      console.warn('Failed to load reports:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  // When parent sync finishes, reload local reports list
  useEffect(() => {
    if (!isSyncing) {
      loadReports();
      setRefreshing(false);
    }
  }, [isSyncing, loadReports]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      const items = await ReportsService.syncReports();
      setReports(items);
    } catch {
      if (onRefreshPortal) {
        try {
          await onRefreshPortal();
        } catch {}
      } else {
        await loadReports();
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenReport = async (item: ReportItem) => {
    if (activeOpeningId) return;

    setActiveOpeningId(item.id);
    setDownloadProgress(0);

    try {
      await ReportsService.openReport(item, (fraction) => {
        setDownloadProgress(fraction);
      });
      // Refresh local cache indicators
      await loadReports();
    } catch (err: any) {
      console.warn('Error opening report PDF:', err);
      Alert.alert(
        'Could Not Open Report',
        err?.message || 'Failed to download or open the PDF report. Please check your connection and try again.'
      );
    } finally {
      setActiveOpeningId(null);
      setDownloadProgress(0);
    }
  };

  const renderReportCard = ({ item }: { item: ReportItem }) => {
    const isOpeningThis = activeOpeningId === item.id;
    const isCumulative = item.type.toLowerCase().includes('cumulative') || item.annotation.toLowerCase().includes('cumulative');
    const displayTitle = ReportsService.formatReportTitle(item);

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() => handleOpenReport(item)}
        disabled={isOpeningThis}
      >
        <View style={styles.cardContent}>
          {/* Left Icon */}
          <View style={styles.iconContainer}>
            <Ionicons
              name={isCumulative ? 'ribbon' : 'document-text'}
              size={24}
              color={isCumulative ? theme.colors.pink : theme.colors.primary}
            />
          </View>

          {/* Minimal Title Text */}
          <View style={styles.textContainer}>
            <Text style={styles.reportTitle} numberOfLines={2}>
              {displayTitle}
            </Text>
            {item.fileSizeFormatted ? (
              <Text style={styles.reportMetaText}>
                PDF • {item.fileSizeFormatted}
              </Text>
            ) : (
              <Text style={styles.reportMetaText}>
                PDF Document
              </Text>
            )}
          </View>

          {/* Action / Progress Indicator */}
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
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={onBack}
          activeOpacity={0.7}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Grade Reports</Text>

        <TouchableOpacity
          style={styles.headerButton}
          onPress={handleManualRefresh}
          activeOpacity={0.7}
          disabled={refreshing || isSyncing}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          {refreshing || isSyncing ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <Ionicons name="refresh" size={22} color={theme.colors.primary} />
          )}
        </TouchableOpacity>
      </View>

      {/* Main List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading reports...</Text>
        </View>
      ) : reports.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="newspaper-outline" size={42} color={theme.colors.textSecondary} />
          </View>
          <Text style={styles.emptyTitle}>No Grade Reports Found</Text>
          <Text style={styles.emptySubtitle}>
            Pull down or tap the refresh button above to fetch grade reports from Shiksha portal.
          </Text>
          <TouchableOpacity
            style={styles.emptyRefreshBtn}
            activeOpacity={0.8}
            onPress={handleManualRefresh}
            disabled={refreshing || isSyncing}
          >
            <Ionicons name="refresh" size={16} color={theme.colors.textDark} style={{ marginRight: 6 }} />
            <Text style={styles.emptyRefreshBtnText}>
              {refreshing || isSyncing ? 'Syncing...' : 'Refresh Reports'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(item) => item.id}
          renderItem={renderReportCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom + 16 }
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing || isSyncing}
              onRefresh={handleManualRefresh}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
              progressBackgroundColor={theme.colors.surface}
            />
          }
        />
      )}
    </View>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.borderSubtle,
  },
  headerButton: {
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
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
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
  reportTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    lineHeight: 20,
    marginBottom: 4,
  },
  reportMetaText: {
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
    backgroundColor: Theme.colors.surfaceGlassSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: Theme.colors.textSecondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: Theme.radii.avatar,
    backgroundColor: Theme.colors.surfaceGlassSubtle,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: Theme.radii.pill,
  },
  emptyRefreshBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  offlineBanner: {
    backgroundColor: Theme.colors.error,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: Theme.spacing.padding,
  },
  bannerText: {
    color: Theme.colors.textPrimary,
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 8,
  },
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
});
