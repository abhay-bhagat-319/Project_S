import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { UpdateService } from '../services/UpdateService';

interface BackgroundDownloadPillProps {
  versionTag: string;
  onPressInstall: (versionTag: string) => void;
}

export default React.memo(function BackgroundDownloadPill({
  versionTag,
  onPressInstall,
}: BackgroundDownloadPillProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [downloadState, setDownloadState] = useState<{
    isDownloading: boolean;
    progress: number;
    isComplete: boolean;
    activeVer: string;
  }>({
    isDownloading: false,
    progress: 0,
    isComplete: false,
    activeVer: versionTag || '',
  });

  useEffect(() => {
    const initialVersion =
      versionTag ||
      UpdateService.getActiveDownloadVersion() ||
      UpdateService.getCompletedDownloadVersion() ||
      '';
    if (initialVersion && UpdateService.isDownloading(initialVersion)) {
      const initialProgress = UpdateService.getActiveDownloadProgress(initialVersion);
      setDownloadState({
        isDownloading: true,
        progress: Math.max(0.01, initialProgress),
        isComplete: false,
        activeVer: initialVersion,
      });
    } else if (UpdateService.getCompletedDownloadVersion()) {
      const completedVer = UpdateService.getCompletedDownloadVersion()!;
      setDownloadState({
        isDownloading: false,
        progress: 1,
        isComplete: true,
        activeVer: completedVer,
      });
    }

    const unsubscribe = UpdateService.addProgressListener((fraction) => {
      const currentVer =
        UpdateService.getActiveDownloadVersion() ||
        UpdateService.getCompletedDownloadVersion() ||
        versionTag ||
        '';
      if (fraction <= 0) {
        setDownloadState((prev) => ({
          ...prev,
          isDownloading: false,
          progress: 0,
          isComplete: false,
        }));
        return;
      }
      setDownloadState((prev) => ({
        isDownloading: fraction > 0 && fraction < 1,
        progress: fraction,
        isComplete: fraction >= 1,
        activeVer: currentVer || prev.activeVer,
      }));
    });
    return unsubscribe;
  }, [versionTag]);

  const { isDownloading, progress, isComplete, activeVer } = downloadState;
  const displayVersion =
    versionTag ||
    activeVer ||
    UpdateService.getActiveDownloadVersion() ||
    UpdateService.getCompletedDownloadVersion() ||
    '';

  if (!isDownloading && !isComplete) return null;

  const handleDismiss = () => {
    UpdateService.clearCompletedDownloadVersion();
    setDownloadState((prev) => ({ ...prev, isDownloading: false, isComplete: false }));
  };

  const percent = Math.round(progress * 100);
  const bottomPos = Math.max(16, insets.bottom + theme.layout.navBarBaseBottom) + theme.layout.navBarHeight + 12;

  return (
    <View style={[styles.pillWrapper, { bottom: bottomPos }]} pointerEvents="box-none">
      <TouchableOpacity
        style={[
          styles.pillContainer,
          isComplete ? styles.completeContainer : styles.downloadingContainer,
        ]}
        onPress={isComplete && displayVersion ? () => onPressInstall(displayVersion) : undefined}
        activeOpacity={isComplete ? 0.8 : 1}
      >
        <View style={styles.iconWrapper}>
          {isComplete ? (
            <Ionicons name="checkmark-circle" size={18} color={theme.colors.onPrimary} />
          ) : (
            <ActivityIndicator size="small" color={theme.colors.onPrimary} />
          )}
        </View>

        <View style={styles.textWrapper}>
          <Text style={styles.titleText}>
            {isComplete
              ? `Update${displayVersion ? ` v${displayVersion}` : ''} Ready`
              : `Downloading${displayVersion ? ` v${displayVersion}` : ''}`}
          </Text>
          <Text style={styles.subtitleText}>
            {isComplete ? 'Tap to Install now' : `${percent}% completed`}
          </Text>
        </View>

        {!isComplete && (
          <View style={styles.percentBadge}>
            <Text style={styles.percentText}>{percent}%</Text>
          </View>
        )}

        {isComplete && (
          <TouchableOpacity
            style={styles.dismissBtn}
            onPress={handleDismiss}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={16} color={withAlpha(theme.colors.onPrimary, 0.7)} />
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    </View>
  );
});

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  pillWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 380,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Theme.radii.xl,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
    borderWidth: 1,
  },
  downloadingContainer: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primary,
  },
  completeContainer: {
    backgroundColor: Theme.colors.successDeep,
    borderColor: Theme.colors.success,
  },
  iconWrapper: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: withAlpha(Theme.colors.onPrimary, 0.2),
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  textWrapper: {
    flex: 1,
  },
  titleText: {
    color: Theme.colors.onPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  subtitleText: {
    color: withAlpha(Theme.colors.onPrimary, 0.8),
    fontSize: 11,
    marginTop: 1,
  },
  percentBadge: {
    backgroundColor: Theme.colors.scrimSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Theme.radii.md,
    marginLeft: 8,
  },
  percentText: {
    color: Theme.colors.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  dismissBtn: {
    padding: 4,
    marginLeft: 6,
  },
});
