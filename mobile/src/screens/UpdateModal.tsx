import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Linking,
  Alert,
  Dimensions,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { UpdateInfo, UpdateService } from '../services/UpdateService';

interface UpdateModalProps {
  visible: boolean;
  updateInfo: UpdateInfo | null;
  onClose: () => void;
  onSnooze?: (versionTag: string) => void;
  onDownloadCompleted?: (versionTag: string) => void;
}

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

type DownloadStatus = 'IDLE' | 'DOWNLOADING' | 'READY_TO_INSTALL' | 'ERROR';
type ActiveInfoKey = 'DOWNLOAD_NOW' | 'REMIND_LATER' | 'INSTALL_NOW' | null;

export default function UpdateModal({
  visible,
  updateInfo,
  onClose,
  onSnooze,
  onDownloadCompleted,
}: UpdateModalProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [internalVisible, setInternalVisible] = useState(visible);
  const [status, setStatus] = useState<DownloadStatus>('IDLE');
  const [progress, setProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isApkCached, setIsApkCached] = useState<boolean>(false);
  const [activeInfo, setActiveInfo] = useState<ActiveInfoKey>(null);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (visible && updateInfo) {
      setInternalVisible(true);
      setActiveInfo(null);
      setErrorMessage('');

      // Check if already downloading or verified in cache
      if (UpdateService.isDownloading(updateInfo.latestVersion)) {
        setIsApkCached(false);
        setProgress(UpdateService.getActiveDownloadProgress(updateInfo.latestVersion));
        setStatus('DOWNLOADING');
      } else if (updateInfo.isCached) {
        setIsApkCached(true);
        setStatus('READY_TO_INSTALL');
      } else {
        setIsApkCached(false);
        setStatus('IDLE');
        checkCacheStatus();
      }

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
  }, [visible, updateInfo]);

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

  // Subscribe to live background download progress
  useEffect(() => {
    if (!visible || !updateInfo) return;

    const unsubscribe = UpdateService.addProgressListener((fraction) => {
      setProgress(fraction);
      if (fraction >= 1) {
        setIsApkCached(true);
        setStatus('READY_TO_INSTALL');
        onDownloadCompleted?.(updateInfo.latestVersion);
      } else if (fraction > 0) {
        setStatus('DOWNLOADING');
      }
    });

    return () => {
      unsubscribe();
    };
  }, [visible, updateInfo]);

  const checkCacheStatus = async () => {
    if (!updateInfo) return;
    const cached = await UpdateService.isApkCached(
      updateInfo.latestVersion,
      updateInfo.apkSizeBytes,
      updateInfo.apkSha256
    );
    setIsApkCached(cached);
    if (cached) {
      setStatus('READY_TO_INSTALL');
    }
  };

  if (!internalVisible || !updateInfo) return null;

  const hasVerifiedChecksum = UpdateService.isValidSha256(updateInfo.apkSha256);

  const handleDownloadOrInstall = async () => {
    if ((!updateInfo.apkDownloadUrl || !hasVerifiedChecksum) && !isApkCached) {
      await Linking.openURL(updateInfo.htmlUrl);
      handleDismiss();
      return;
    }

    try {
      // If already cached, launch the installer immediately
      if (isApkCached) {
        await UpdateService.installCachedApk(updateInfo.latestVersion, updateInfo.apkSha256);
        handleDismiss();
        return;
      }

      // If already in progress, keep UI in downloading mode
      if (UpdateService.isDownloading(updateInfo.latestVersion)) {
        return;
      }

      setStatus('DOWNLOADING');
      setProgress(0);
      setErrorMessage('');

      // Start user-approved background download (continues across minimize/exit & posts install notification)
      await UpdateService.startApprovedBackgroundDownload(
        updateInfo,
        (fraction) => {
          setProgress(fraction);
        }
      );

      setStatus('READY_TO_INSTALL');
      setIsApkCached(true);
      onDownloadCompleted?.(updateInfo.latestVersion);
    } catch (err: any) {
      console.error('[UpdateModal] Download failed:', err);
      setStatus('ERROR');
      setErrorMessage(err?.message || 'Download was interrupted. Please retry.');
    }
  };

  const handleRemindLater = async () => {
    await UpdateService.snoozeUpdate(updateInfo.latestVersion);
    if (onSnooze) {
      onSnooze(updateInfo.latestVersion);
    }
    handleDismiss();
  };

  const handleOpenBrowser = async () => {
    await Linking.openURL(updateInfo.htmlUrl);
    handleDismiss();
  };

  const toggleInfo = (key: ActiveInfoKey) => {
    setActiveInfo((prev) => (prev === key ? null : key));
  };

  const isDownloading = status === 'DOWNLOADING';

  const infoDescriptions: Record<string, { title: string; desc: string; icon: any }> = {
    DOWNLOAD_NOW: {
      title: 'Download Update',
      desc: 'Downloads the update package in the background. You can close this screen or minimize the app freely while it downloads.',
      icon: 'cloud-download-outline',
    },
    INSTALL_NOW: {
      title: 'Install Now',
      desc: 'The update package is already verified and saved on your phone. Opens the installer instantly without downloading again.',
      icon: 'checkmark-circle-outline',
    },
    REMIND_LATER: {
      title: 'Remind Me Later',
      desc: 'Dismisses this prompt for now. You can check for updates or install anytime from Settings.',
      icon: 'time-outline',
    },
  };

  return (
    <Modal
      visible={internalVisible}
      animationType="none"
      transparent={true}
      onRequestClose={handleDismiss}
      statusBarTranslucent={true}
    >
      <View style={styles.modalOverlay}>
        {/* Animated Backdrop: Fades in on the spot */}
        <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
          <TouchableOpacity
            style={styles.modalDismiss}
            activeOpacity={1}
            onPress={handleDismiss}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.modalContainer,
            {
              paddingBottom: Math.max(24, insets.bottom + 16),
              transform: [{ translateY: slideAnim }],
            }
          ]}
        >
          {/* Sheet Handle */}
          <View style={styles.sheetHandle} />

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBadge}>
                <Ionicons name="sparkles" size={22} color={theme.colors.primary} />
              </View>
              <View style={styles.titleWrapper}>
                <Text style={styles.modalTitle}>New Update Available</Text>
                <View style={styles.versionRow}>
                  <View style={styles.versionBadge}>
                    <Text style={styles.currentVersionText}>v{updateInfo.currentVersion}</Text>
                    <Ionicons name="arrow-forward" size={12} color={theme.colors.textSecondary} style={{ marginHorizontal: 4 }} />
                    <Text style={styles.latestVersionText}>v{updateInfo.latestVersion}</Text>
                  </View>
                  {updateInfo.apkArchitecture === 'arm64-v8a' && (
                    <View style={[styles.sizeBadge, { backgroundColor: theme.colors.primarySoft }]}>
                      <Ionicons name="hardware-chip-outline" size={11} color={theme.colors.primary} style={{ marginRight: 3 }} />
                      <Text style={[styles.sizeBadgeText, { color: theme.colors.primary }]}>ARM64</Text>
                    </View>
                  )}
                  {isApkCached ? (
                    <View style={[styles.sizeBadge, { backgroundColor: theme.colors.successSoft }]}>
                      <Ionicons name="checkmark-done" size={12} color={theme.colors.success} style={{ marginRight: 3 }} />
                      <Text style={[styles.sizeBadgeText, { color: theme.colors.success }]}>Downloaded</Text>
                    </View>
                  ) : updateInfo.apkSizeFormatted ? (
                    <View style={styles.sizeBadge}>
                      <Ionicons name="cube-outline" size={11} color={theme.colors.lavender} style={{ marginRight: 3 }} />
                      <Text style={styles.sizeBadgeText}>{updateInfo.apkSizeFormatted}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>

            <TouchableOpacity style={styles.closeBtn} onPress={handleDismiss} activeOpacity={0.7}>
              <Ionicons name="close" size={18} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Release Title */}
          {updateInfo.releaseName ? (
            <Text style={styles.releaseNameText}>{updateInfo.releaseName}</Text>
          ) : null}

          {/* Changelog Card */}
          <View style={styles.changelogCard}>
            <View style={styles.changelogHeader}>
              <Ionicons name="document-text-outline" size={14} color={theme.colors.textSecondary} />
              <Text style={styles.changelogTitle}>What's New</Text>
            </View>
            <ScrollView style={styles.changelogScroll} nestedScrollEnabled={true}>
              <Text style={styles.changelogText}>
                {updateInfo.releaseNotes || 'Bug fixes, stability, and performance improvements.'}
              </Text>
            </ScrollView>
          </View>

          {/* Active Info Tooltip Card */}
          {activeInfo && infoDescriptions[activeInfo] && (
            <View style={styles.infoBox}>
              <View style={styles.infoHeaderRow}>
                <Ionicons name={infoDescriptions[activeInfo].icon} size={15} color={theme.colors.primary} style={{ marginRight: 6 }} />
                <Text style={styles.infoTitle}>{infoDescriptions[activeInfo].title}</Text>
                <TouchableOpacity onPress={() => setActiveInfo(null)} style={{ marginLeft: 'auto' }}>
                  <Ionicons name="close-circle" size={16} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>
              <Text style={styles.infoDesc}>{infoDescriptions[activeInfo].desc}</Text>
            </View>
          )}

          {/* Active Download Progress Section */}
          {isDownloading && (
            <View style={styles.progressSection}>
              <View style={styles.progressInfoRow}>
                <View style={styles.progressStatusRow}>
                  <ActivityIndicator size="small" color={theme.colors.primary} style={{ marginRight: 6 }} />
                  <Text style={styles.progressStatusText}>Downloading update in background...</Text>
                </View>
                <Text style={styles.progressPercentText}>{Math.round(progress * 100)}%</Text>
              </View>

              <View style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    { width: `${Math.max(5, Math.min(100, progress * 100))}%` }
                  ]}
                />
              </View>
            </View>
          )}

          {/* Error Banner */}
          {status === 'ERROR' && (
            <View style={styles.errorCard}>
              <Ionicons name="alert-circle" size={18} color={theme.colors.error} style={{ marginRight: 8 }} />
              <Text style={styles.errorText} numberOfLines={2}>
                {errorMessage}
              </Text>
            </View>
          )}

          {/* Unified Action Buttons Container */}
          <View style={styles.actionButtonsContainer}>
            {/* Unified Primary Button: Download Update / Install Now */}
            <View style={styles.buttonWithInfoRow}>
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  isApkCached ? styles.installBtn : styles.primaryBtn,
                  isDownloading && styles.downloadingBtn
                ]}
                onPress={handleDownloadOrInstall}
                activeOpacity={0.8}
              >
                {isDownloading ? (
                  <View style={styles.btnRow}>
                    <ActivityIndicator size="small" color={theme.colors.onPrimary} style={{ marginRight: 8 }} />
                    <Text style={styles.primaryBtnText}>Downloading ({Math.round(progress * 100)}%)...</Text>
                  </View>
                ) : (
                  <View style={styles.btnRow}>
                    <Ionicons
                      name={isApkCached ? 'shield-checkmark-outline' : 'cloud-download-outline'}
                      size={18}
                      color={theme.colors.onPrimary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.primaryBtnText}>
                      {isApkCached
                        ? 'Install Now'
                        : !hasVerifiedChecksum
                        ? 'Download via Browser'
                        : status === 'ERROR'
                        ? 'Retry Download'
                        : 'Download Update'}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.infoIconBtn}
                onPress={() => toggleInfo(isApkCached ? 'INSTALL_NOW' : 'DOWNLOAD_NOW')}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={20}
                  color={activeInfo === (isApkCached ? 'INSTALL_NOW' : 'DOWNLOAD_NOW') ? theme.colors.primary : theme.colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            {/* Secondary Button: Remind Me Later */}
            <View style={styles.buttonWithInfoRow}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.tertiaryActionBtn]}
                onPress={handleRemindLater}
                activeOpacity={0.8}
              >
                <Ionicons name="time-outline" size={16} color={theme.colors.textSecondary} style={{ marginRight: 6 }} />
                <Text style={styles.tertiaryActionBtnText}>Remind Me Later</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.infoIconBtn}
                onPress={() => toggleInfo('REMIND_LATER')}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={20}
                  color={activeInfo === 'REMIND_LATER' ? theme.colors.primary : theme.colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            {/* GitHub Link footer */}
            <TouchableOpacity
              style={styles.gitHubLink}
              onPress={handleOpenBrowser}
              activeOpacity={0.7}
            >
              <Ionicons name="logo-github" size={14} color={theme.colors.textSecondary} style={{ marginRight: 5 }} />
              <Text style={styles.gitHubLinkText}>View Release on GitHub</Text>
            </TouchableOpacity>
          </View>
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
    backgroundColor: withAlpha(Theme.colors.black, 0.7),
  },
  modalDismiss: {
    flex: 1,
  },
  modalContainer: {
    width: '100%',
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
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: Theme.radii.lg,
    backgroundColor: Theme.colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.3),
  },
  titleWrapper: {
    flex: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    letterSpacing: -0.3,
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  versionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surfaceGlass,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Theme.radii.sm,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.textPrimary, 0.12),
  },
  currentVersionText: {
    fontSize: 11,
    color: Theme.colors.textSecondary,
    fontWeight: '500',
  },
  latestVersionText: {
    fontSize: 11,
    color: Theme.colors.primary,
    fontWeight: '700',
  },
  sizeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    backgroundColor: withAlpha(Theme.colors.lavender, 0.1),
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Theme.radii.sm,
  },
  sizeBadgeText: {
    fontSize: 11,
    color: Theme.colors.lavender,
    fontWeight: '600',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: Theme.radii.xl,
    backgroundColor: Theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.textPrimary, 0.12),
  },
  releaseNameText: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    marginBottom: 10,
  },
  changelogCard: {
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.xl,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    marginBottom: 14,
  },
  changelogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  changelogTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
    marginLeft: 5,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  changelogScroll: {
    maxHeight: 120,
  },
  changelogText: {
    fontSize: 13,
    lineHeight: 19,
    color: Theme.colors.textSecondary,
  },
  progressSection: {
    marginBottom: 14,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.05),
    padding: 12,
    borderRadius: Theme.radii.lg,
    borderWidth: 1,
    borderColor: Theme.colors.surfaceGlassStrong,
  },
  progressInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  progressStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressStatusText: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  progressPercentText: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.primary,
  },
  progressBarTrack: {
    height: 6,
    borderRadius: Theme.radii.xs,
    backgroundColor: Theme.colors.border,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.xs,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: withAlpha(Theme.colors.error, 0.1),
    borderRadius: Theme.radii.md,
    padding: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.error, 0.25),
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: Theme.colors.error,
  },
  infoBox: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
    borderRadius: Theme.radii.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.25),
    marginBottom: 12,
  },
  infoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  infoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.primary,
  },
  infoDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: Theme.colors.textPrimary,
  },
  actionButtonsContainer: {
    marginTop: 4,
    gap: 8,
  },
  buttonWithInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: Theme.radii.lg,
  },
  primaryBtn: {
    backgroundColor: Theme.colors.primary,
    shadowColor: Theme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  downloadingBtn: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.85),
  },
  installBtn: {
    backgroundColor: Theme.colors.successDeep, // Green for instant install
    shadowColor: Theme.colors.successDeep,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  tertiaryActionBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.textPrimary, 0.12),
  },
  tertiaryActionBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: Theme.colors.textSecondary,
  },
  infoIconBtn: {
    width: 40,
    height: 46,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.onPrimary,
  },
  gitHubLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    marginTop: 2,
  },
  gitHubLinkText: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    fontWeight: '500',
  },
});
