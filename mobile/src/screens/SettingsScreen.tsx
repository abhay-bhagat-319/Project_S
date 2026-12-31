import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import MaterialSwitch from '../components/MaterialSwitch';
import { SecureStorageService } from '../services/SecureStorageService';
import { CacheService } from '../services/CacheService';
import { SessionLifecycleManager } from '../services/SessionLifecycleManager';
import { HttpPortalClient } from '../services/HttpPortalClient';
import { UpdateService, UpdateInfo } from '../services/UpdateService';
import { LifetimePingService } from '../services/LifetimePingService';
import { AppConfig } from '../constants/Config';
import CreditsModal from './CreditsModal';
import DownloadV2Icon from '../components/icons/DownloadV2Icon';

interface SettingsScreenProps {
  onLogout: () => void;
  onCredentialsUpdated: () => void;
  onRefreshPortal?: () => void;
  onOpenUpdateModal?: (info: UpdateInfo) => void;
  onUpdateStatusChecked?: (info: UpdateInfo) => void;
  hasUpdate?: boolean;
  updateInfo?: UpdateInfo | null;
}

export default function SettingsScreen({
  onLogout,
  onCredentialsUpdated,
  onRefreshPortal,
  onOpenUpdateModal,
  onUpdateStatusChecked,
  hasUpdate = false,
  updateInfo = null,
}: SettingsScreenProps) {
  const insets = useSafeAreaInsets();
  const { theme, isDark, toggleTheme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [cacheSize, setCacheSize] = useState<string>('...');
  const [creditsModalVisible, setCreditsModalVisible] = useState(false);

  useEffect(() => {
    loadSettings();
    loadCacheSize();
  }, []);

  const loadCacheSize = async () => {
    try {
      const stats = await CacheService.getCacheStats();
      setCacheSize(stats.formatted);
    } catch {
      setCacheSize('0 KB');
    }
  };

  const loadSettings = async () => {
    const isBioEnabled = await SecureStorageService.isBiometricsEnabled();
    setBiometricsEnabled(isBioEnabled);

    const creds = await SecureStorageService.getCredentials();
    if (creds) {
      setUsername(creds.username);
    }
  };

  const handleToggleBiometrics = async (val: boolean) => {
    if (val) {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        Alert.alert(
          'Biometrics Unavailable',
          'Please enroll a fingerprint or face lock in your device settings before enabling Biometric Lock.'
        );
        return;
      }
    }
    setBiometricsEnabled(val);
    await SecureStorageService.setBiometricsEnabled(val);
    Alert.alert('Biometrics Updated', `Biometric unlock has been ${val ? 'enabled' : 'disabled'}.`);
  };

  const handleUpdateCredentials = async () => {
    if (!username.trim() || !password.trim()) {
      Alert.alert('Required Fields', 'Please fill in both LDAP username and password.');
      return;
    }
    setLoading(true);
    try {
      const authResult = await SessionLifecycleManager.authenticate(username.trim(), password.trim());
      if (authResult.success) {
        await SecureStorageService.saveCredentials(username.trim(), password.trim());
        setPassword('');
        setShowUpdateForm(false);
        Alert.alert('Success', 'LDAP credentials updated successfully.');
        onCredentialsUpdated(); // Trigger refetch of profile details
      } else {
        Alert.alert('Authentication Failed', authResult.message || 'Invalid username or password. Credentials not updated.');
      }
    } catch (e: any) {
      Alert.alert('Update Failed', e?.message || 'An error occurred during verification.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearCache = async () => {
    Alert.alert(
      "Clear Local Cache",
      `Are you sure you want to clear your offline student dashboard, course cache, and downloaded update packages? (${cacheSize})`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: async () => {
            await CacheService.clearCache();
            await loadCacheSize();
            if (onRefreshPortal) {
              onRefreshPortal();
            }
            Alert.alert("Cache Cleared", "Local offline records and downloaded packages have been wiped.");
          }
        }
      ]
    );
  };

  const handleCheckForUpdates = async () => {
    try {
      setCheckingUpdate(true);
      const info = await UpdateService.checkForUpdate();
      if (onUpdateStatusChecked) {
        onUpdateStatusChecked(info);
      }
      if (info.hasUpdate) {
        if (onOpenUpdateModal) {
          onOpenUpdateModal(info);
        } else {
          Alert.alert(
            'Update Available',
            `Version ${info.latestVersion} is available.`,
            [
              { text: 'Open in Browser', onPress: () => Linking.openURL(info.htmlUrl) },
              { text: 'Later', style: 'cancel' }
            ]
          );
        }
      } else {
        Alert.alert(
          'Up to Date',
          `You are running the latest version of Project_S (v${info.currentVersion}).`
        );
      }
    } catch (e: any) {
      if (hasUpdate && updateInfo && onOpenUpdateModal) {
        Alert.alert(
          'Refresh Failed',
          `Could not reach GitHub right now, but v${updateInfo.latestVersion} was already found.`,
          [
            { text: `View v${updateInfo.latestVersion}`, onPress: () => onOpenUpdateModal(updateInfo) },
            { text: 'Cancel', style: 'cancel' },
          ]
        );
      } else {
        Alert.alert(
          'Check Failed',
          e?.message || 'Could not reach GitHub Releases. Please check your internet connection.'
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleOpenWhatsApp = async () => {
    try {
      await Linking.openURL(AppConfig.COMMUNITY_WHATSAPP_URL);
    } catch (e) {
      Alert.alert(
        'Unable to Open Link',
        'Could not open the WhatsApp invite link. Please check if you have WhatsApp installed or an active browser.'
      );
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out? This will clear all secure credentials and local cached data.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            // Stop running syncs first so they cannot write this student's data back after the wipe
            HttpPortalClient.cancelActiveSyncs();
            await SecureStorageService.clearCredentials();
            await CacheService.clearCache();
            // Fire session purge asynchronously
            SessionLifecycleManager.purgeSession().catch(() => { });
            onLogout();
          }
        }
      ]
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: theme.layout.baseScrollBottomPadding + insets.bottom }
      ]}
    >

      {/* Appearance Section */}
      <Text style={styles.sectionTitle}>Appearance</Text>
      <View style={styles.sectionCard}>
        <View style={styles.settingItem}>
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>Dark Theme</Text>
            <Text style={styles.settingDescription}>
              {isDark ? 'Dark palette enabled' : 'Light palette enabled'}
            </Text>
          </View>
          <MaterialSwitch
            value={isDark}
            onValueChange={() => toggleTheme()}
            activeIcon="moon"
            inactiveIcon="sunny"
            accessibilityLabel="Toggle dark theme"
          />
        </View>
      </View>

      {/* Security Section */}
      <Text style={styles.sectionTitle}>Security Settings</Text>
      <View style={styles.sectionCard}>
        <View style={styles.settingItem}>
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>Enable Biometric Lock</Text>
            <Text style={styles.settingDescription}>Prompt FaceID/Fingerprint on startup</Text>
          </View>
          <MaterialSwitch
            value={biometricsEnabled}
            onValueChange={handleToggleBiometrics}
            accessibilityLabel="Enable biometric lock"
          />
        </View>

        <TouchableOpacity
          style={[styles.settingItem, styles.borderTop]}
          onPress={() => setShowUpdateForm(!showUpdateForm)}
        >
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>Update LDAP Credentials</Text>
            <Text style={styles.settingDescription}>Change stored student portal password</Text>
          </View>
          <Ionicons
            name={showUpdateForm ? "chevron-up" : "chevron-down"}
            size={20}
            color={theme.colors.textSecondary}
          />
        </TouchableOpacity>

        {showUpdateForm && (
          <View style={styles.formContainer}>
            <TextInput
              style={styles.input}
              placeholder="LDAP Username"
              placeholderTextColor={theme.colors.textSecondary}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
            />
            <View style={styles.passwordInputContainer}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="New LDAP Password"
                placeholderTextColor={theme.colors.textSecondary}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.eyeBtn}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={theme.colors.textSecondary}
                />
              </TouchableOpacity>
            </View>
            {loading ? (
              <ActivityIndicator size="small" color={theme.colors.primary} style={styles.spinner} />
            ) : (
              <TouchableOpacity style={styles.saveBtn} onPress={handleUpdateCredentials}>
                <Text style={styles.saveBtnText}>Verify & Save</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Storage & Cache Section */}
      <Text style={styles.sectionTitle}>System Settings</Text>
      <View style={styles.sectionCard}>
        <TouchableOpacity style={styles.settingItem} onPress={handleClearCache} activeOpacity={0.7}>
          <View style={styles.settingTextContainer}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.settingLabel}>Clear Local Cache</Text>
              <View style={styles.sizePill}>
                <Text style={styles.sizePillText}>{cacheSize}</Text>
              </View>
            </View>
            <Text style={styles.settingDescription}>Erase stored dashboards, charts & downloaded update files</Text>
          </View>
          <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
        </TouchableOpacity>
      </View>

      {/* App & Updates Section */}
      <Text style={styles.sectionTitle}>App & Updates</Text>
      <View style={styles.sectionCard}>
        <View style={styles.settingItem}>
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>App Version</Text>
            <Text style={styles.settingDescription}>Open source student community build</Text>
          </View>
          <View style={styles.versionBadge}>
            <Text style={styles.versionBadgeText}>v{UpdateService.getCurrentVersion()}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.settingItem, styles.borderTop]}
          onPress={handleCheckForUpdates}
          disabled={checkingUpdate}
          activeOpacity={0.7}
        >
          <View style={styles.settingTextContainer}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.settingLabel, hasUpdate && styles.highlightedUpdateText]}>
                Check for Updates
              </Text>
              {hasUpdate && (
                <View style={styles.updateAvailablePill}>
                  {/*<Ionicons name="sparkles" size={11} color={theme.colors.warningSoft} style={{ marginRight: 3 }} />*/}
                  <Text style={styles.updateAvailablePillText}>
                    {updateInfo?.latestVersion
                      ? updateInfo.isCached
                        ? `v${updateInfo.latestVersion} Ready`
                        : `v${updateInfo.latestVersion} Available`
                      : 'Update Available'}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.settingDescription, hasUpdate && { color: theme.colors.warningSoft }]}>
              {hasUpdate
                ? updateInfo?.isCached
                  ? 'Downloaded & verified — tap to install now'
                  : 'Tap to view release notes and download the update'
                : 'Fetch latest release notes & APK from GitHub'}
            </Text>
          </View>
          {checkingUpdate ? (
            <ActivityIndicator size="small" color={hasUpdate ? theme.colors.warning : theme.colors.primary} />
          ) : (
            <DownloadV2Icon
              size={22}
              color={hasUpdate ? theme.colors.warning : theme.colors.primary}
            />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.settingItem, styles.borderTop]}
          onPress={handleOpenWhatsApp}
          activeOpacity={0.7}
        >
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>WhatsApp Feedback Group</Text>
            <Text style={styles.settingDescription}>Report bugs, suggest features & chat with devs</Text>
          </View>
          <Ionicons name="logo-whatsapp" size={20} color={theme.colors.brandWhatsapp} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.settingItem, styles.borderTop]}
          onPress={() => Linking.openURL(UpdateService.RELEASES_WEB_URL)}
          activeOpacity={0.7}
        >
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>GitHub Repository</Text>
            <Text style={styles.settingDescription}>View source code, issues & releases</Text>
          </View>
          <Ionicons name="open-outline" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* About & Community Section */}
      <Text style={styles.sectionTitle}>About & Credits</Text>
      <View style={styles.sectionCard}>
        <TouchableOpacity
          style={styles.settingItem}
          onPress={() => setCreditsModalVisible(true)}
          activeOpacity={0.7}
        >
          <View style={styles.settingTextContainer}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.settingLabel}>Project Credits & Contributors</Text>
              <View style={styles.heartPill}>
                <Ionicons name="heart" size={10} color={theme.colors.heart} />
              </View>
            </View>
            <Text style={styles.settingDescription}>Meet the maintainers and open-source contributors</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.settingItem, styles.borderTop]}
          onPress={() => {
            const target =
              LifetimePingService.getServerBaseUrl() || `${AppConfig.REPO_WEB_URL}/tree/main/server`;
            Linking.openURL(target).catch(() => {});
          }}
          activeOpacity={0.7}
        >
          <View style={styles.settingTextContainer}>
            <Text style={styles.settingLabel}>Lifetime Ping Transparency</Text>
            <Text style={styles.settingDescription}>
              {LifetimePingService.getServerBaseUrl()
                ? 'Visit the ping server to see how the one-time count is handled'
                : 'Inspect the open-source one-time ping server implementation'}
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Account Section */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={20} color={theme.colors.onPrimary} style={styles.logoutIcon} />
        <Text style={styles.logoutText}>Log Out from Application</Text>
      </TouchableOpacity>



      {/* Credits & Contributors Modal */}
      <CreditsModal
        visible={creditsModalVisible}
        onClose={() => setCreditsModalVisible(false)}
      />

    </ScrollView>
  );
}

const createStyles = (Theme: AppTheme) => ({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  scrollContent: {
    padding: Theme.spacing.padding,
    paddingBottom: 40,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold' as const,
    color: Theme.colors.textSecondary,
    marginBottom: Theme.spacing.gapTight,
    textTransform: 'uppercase' as const,
    letterSpacing: 1,
  },
  sectionCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: Theme.spacing.padding,
    marginBottom: Theme.spacing.gap * 1.5,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Theme.isDark ? 0.25 : 0.08,
    shadowRadius: 8,
    elevation: Theme.isDark ? 4 : 2,
  },
  settingItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: 18,
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
  },
  settingTextContainer: {
    flex: 1,
    marginRight: 10,
  },
  settingLabel: {
    color: Theme.colors.textPrimary,
    fontSize: 15,
    fontWeight: '600' as const,
  },
  settingDescription: {
    color: Theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  formContainer: {
    paddingBottom: 18,
  },
  input: {
    backgroundColor: Theme.colors.background,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radii.widget,
    height: 48,
    color: Theme.colors.textPrimary,
    paddingHorizontal: 16,
    marginBottom: 12,
    fontSize: 14,
  },
  passwordInputContainer: {
    position: 'relative' as const,
    justifyContent: 'center' as const,
    marginBottom: 12,
  },
  passwordInput: {
    marginBottom: 0,
    paddingRight: 48,
  },
  eyeBtn: {
    position: 'absolute' as const,
    right: 14,
    top: 14,
    padding: 2,
  },
  saveBtn: {
    backgroundColor: Theme.colors.primary,
    height: 44,
    borderRadius: Theme.radii.pill,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    marginTop: 6,
  },
  saveBtnText: {
    color: Theme.colors.onPrimary,
    fontSize: 14,
    fontWeight: 'bold' as const,
  },
  spinner: {
    marginTop: 12,
  },
  logoutBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: Theme.colors.error,
    height: 52,
    borderRadius: Theme.radii.pill,
    marginTop: 20,
  },
  logoutIcon: {
    marginRight: 8,
  },
  logoutText: {
    color: Theme.colors.onPrimary,
    fontSize: 15,
    fontWeight: 'bold' as const,
  },
  versionBadge: {
    backgroundColor: Theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.textPrimary, 0.12),
  },
  versionBadgeText: {
    color: Theme.colors.lavender,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  sizePill: {
    backgroundColor: withAlpha(Theme.colors.error, 0.12),
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Theme.radii.sm,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.error, 0.25),
  },
  sizePillText: {
    color: Theme.colors.error,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  highlightedUpdateText: {
    color: Theme.colors.warningSoft,
    fontWeight: '700' as const,
  },
  updateAvailablePill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: withAlpha(Theme.colors.warning, 0.25),
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Theme.radii.sm,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.warning, 0.4),
  },
  updateAvailablePillText: {
    color: Theme.colors.warningSoft,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  heartPill: {
    backgroundColor: Theme.colors.heartSoft,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: Theme.radii.pill,
    marginLeft: 8,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
});
