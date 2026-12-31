import React, { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ActivityIndicator, Alert, StatusBar, Platform, BackHandler, ToastAndroid, AppState as RNAppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Rect } from 'react-native-svg';
import { BlurView, BlurTargetView } from 'expo-blur';

import PagerView from 'react-native-pager-view';

import { AppTheme } from './src/Theme';
import { ThemeProvider, useTheme, useThemedStyles } from './src/context/ThemeContext';
import { SecureStorageService } from './src/services/SecureStorageService';
import { CacheService, ProfileData, AttendanceData, CourseDetail, TimetableData } from './src/services/CacheService';
import { AttendanceBufferMode } from './src/utils/AttendanceCalc';
import { ScraperService } from './src/services/ScraperService';
import { ReportsService } from './src/services/ReportsService';
import { SessionLifecycleManager } from './src/services/SessionLifecycleManager';
import { HttpPortalClient } from './src/services/HttpPortalClient';

import LockScreen from './src/screens/LockScreen';
import LoginScreen from './src/screens/LoginScreen';
import FirstLaunchConsentScreen from './src/screens/FirstLaunchConsentScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import CoursesScreen, { Course } from './src/screens/CoursesScreen';
import AttendanceScreen from './src/screens/AttendanceScreen';
import PortalWebviewScreen, { PortalWebviewHandle } from './src/screens/PortalWebviewScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import AcademicSchedulesScreen from './src/screens/AcademicSchedulesScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import TimetableScreen from './src/screens/TimetableScreen';
import UpdateModal from './src/screens/UpdateModal';
import BackgroundDownloadPill from './src/components/BackgroundDownloadPill';
import { UpdateService, UpdateInfo } from './src/services/UpdateService';
import { NotificationService } from './src/services/NotificationService';
import { LifetimePingService } from './src/services/LifetimePingService';
import InteractiveTabIcon from './src/components/InteractiveTabIcon';
import SyncProgressIndicator from './src/components/SyncProgressIndicator';

const profileLottie = require('./assets/lottie/profile.json');
const attendanceLottie = require('./assets/lottie/attendance.json');
const coursesLottie = require('./assets/lottie/book_courses.json');
const settingsLottie = require('./assets/lottie/settings.json');

type AppState = 'INITIALIZING' | 'NEEDS_CONSENT' | 'NEEDS_LOGIN' | 'LOCKED' | 'LOGGED_IN';
type TabName = 'Profile' | 'Attendance' | 'Courses' | 'Settings';

const TABS: TabName[] = ['Profile', 'Attendance', 'Courses', 'Settings'];
const getTabIndex = (tab: TabName): number => Math.max(0, TABS.indexOf(tab));
const getTabFromIndex = (index: number): TabName =>
  TABS[Math.max(0, Math.min(TABS.length - 1, index))] ?? 'Profile';

interface TabPreviewHandle {
  setPreviewTab: (tab: TabName) => void;
}

const TabHeader = React.memo(
  forwardRef<TabPreviewHandle, { activeTab: TabName; syncActive: boolean }>(function TabHeader(
    { activeTab, syncActive },
    ref
  ) {
    const styles = useThemedStyles(createStyles);
    const [displayTab, setDisplayTab] = useState<TabName>(activeTab);

    useEffect(() => {
      setDisplayTab(activeTab);
    }, [activeTab]);

    useImperativeHandle(
      ref,
      () => ({
        setPreviewTab: (tab: TabName) => {
          setDisplayTab((prev) => (prev === tab ? prev : tab));
        },
      }),
      []
    );

    return (
      <View style={styles.header}>
        <Text style={styles.headerTitle}>
          {displayTab === 'Courses' ? 'My Courses' : displayTab}
        </Text>
        {syncActive && (
          <View style={styles.syncSpinner}>
            <SyncProgressIndicator size={24} />
          </View>
        )}
      </View>
    );
  })
);

interface BottomNavBarProps {
  activeTab: TabName;
  tabNonce: Record<TabName, number>;
  hasUpdate: boolean;
  bottomOffset: number;
  blurTargetRef: React.RefObject<React.ComponentRef<typeof BlurTargetView> | null>;
  onTabPress: (tab: TabName) => void;
}

const NAV_ITEMS: Array<{
  tab: TabName;
  source: any;
  cacheKey: string;
  speed?: number;
}> = [
  { tab: 'Profile', source: profileLottie, cacheKey: 'profile' },
  { tab: 'Attendance', source: attendanceLottie, cacheKey: 'attendance' },
  { tab: 'Courses', source: coursesLottie, cacheKey: 'courses', speed: 2.0 },
  { tab: 'Settings', source: settingsLottie, cacheKey: 'settings', speed: 1.0 },
];

const BottomNavBar = React.memo(
  forwardRef<TabPreviewHandle, BottomNavBarProps>(function BottomNavBar(
    { activeTab, tabNonce, hasUpdate, bottomOffset, blurTargetRef, onTabPress },
    ref
  ) {
    const { theme, isDark } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [displayTab, setDisplayTab] = useState<TabName>(activeTab);

    useEffect(() => {
      setDisplayTab(activeTab);
    }, [activeTab]);

    useImperativeHandle(
      ref,
      () => ({
        setPreviewTab: (tab: TabName) => {
          setDisplayTab((prev) => (prev === tab ? prev : tab));
        },
      }),
      []
    );

    return (
      <View style={[styles.navBarWrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
        <View style={styles.navBarContainer}>
          <BlurView
            intensity={75}
            tint={
              Platform.OS === 'ios'
                ? isDark
                  ? 'systemChromeMaterialDark'
                  : 'systemChromeMaterialLight'
                : isDark
                  ? 'dark'
                  : 'light'
            }
            blurMethod="dimezisBlurView"
            blurTarget={blurTargetRef}
            blurReductionFactor={2}
            style={styles.navBar}
          >
            {NAV_ITEMS.map(({ tab, source, cacheKey, speed }) => {
              const isActive = displayTab === tab;
              const showBadge = tab === 'Settings' && hasUpdate;

              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.navItem, isActive && styles.activeNavItem]}
                  onPress={() => onTabPress(tab)}
                  activeOpacity={0.75}
                  accessibilityRole="tab"
                  accessibilityLabel={tab}
                  accessibilityState={{ selected: isActive }}
                >
                  <View style={styles.iconContainer}>
                    <InteractiveTabIcon
                      source={source}
                      cacheKey={cacheKey}
                      isActive={isActive}
                      size={27}
                      speed={speed}
                      activeColor={theme.colors.onPrimary}
                      inactiveColor={theme.colors.textPrimary}
                      triggerNonce={tabNonce[tab]}
                    />
                    {showBadge && <View style={styles.badgeDot} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </BlurView>
        </View>
      </View>
    );
  })
);

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export type SyncScope = 'ALL' | 'ATTENDANCE' | 'COURSES' | 'MARKS' | 'PROFILE' | 'REPORTS';

function AppContent() {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [appState, setAppState] = useState<AppState>('INITIALIZING');
  const [activeTab, setActiveTab] = useState<TabName>('Profile');
  const [tabNonce, setTabNonce] = useState<Record<TabName, number>>({
    Profile: 0,
    Attendance: 0,
    Courses: 0,
    Settings: 0,
  });
  const [subScreen, setSubScreen] = useState<'academic_schedules' | 'reports' | 'timetable' | null>(null);
  const [portalOverlayVisible, setPortalOverlayVisible] = useState(false);
  const pagerRef = useRef<PagerView>(null);
  const blurTargetRef = useRef<React.ComponentRef<typeof BlurTargetView>>(null);

  // Scraped Data
  const [profileData, setProfileData] = useState<ProfileData | null>(null);
  const [attendanceData, setAttendanceData] = useState<AttendanceData | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseDetails, setCourseDetails] = useState<Record<string, CourseDetail>>({});
  const [timetableData, setTimetableData] = useState<TimetableData | null>(null);
  const [attendanceBufferMode, setAttendanceBufferMode] = useState<AttendanceBufferMode>('true');

  // Sync States
  const [syncActive, setSyncActive] = useState(false);
  const [syncScope, setSyncScope] = useState<SyncScope>('ALL');
  const syncScopeRef = useRef<SyncScope>('ALL');
  const syncResolverRef = useRef<(() => void) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  // Portal Navigation Target
  const [portalTargetUrl, setPortalTargetUrl] = useState<string | null>(null);

  // In-App Update State (download progress is isolated inside BackgroundDownloadPill)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);

  // Isolated swipe/active tab refs so mid-gesture page scroll does not re-render AppContent
  const activeTabRef = useRef<TabName>('Profile');
  const previewTabRef = useRef<TabName>('Profile');
  const headerRef = useRef<TabPreviewHandle>(null);
  const navBarRef = useRef<TabPreviewHandle>(null);

  // Active Credentials
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const portalWebviewRef = useRef<PortalWebviewHandle>(null);
  const lastBackPressRef = useRef<number>(0);

  // Android Hardware Back Button Navigation Handler
  useEffect(() => {
    const handleBackPress = () => {
      // 1. If not logged in, allow default system exit/back
      if (appState !== 'LOGGED_IN') {
        return false;
      }

      // 2. If UpdateModal is open, dismiss it
      if (updateModalVisible) {
        setUpdateModalVisible(false);
        return true;
      }

      // 3. If SubScreen is open (Academic Schedules or Reports), return to Dashboard
      if (subScreen !== null) {
        setSubScreen(null);
        return true;
      }

      // 4. If SRS/Portal overlay is open, check if WebView has back history or close it
      if (portalOverlayVisible) {
        const handledByWebview = portalWebviewRef.current?.handleBackPress();
        if (handledByWebview) {
          return true;
        }
        setPortalOverlayVisible(false);
        return true;
      }

      // 5. If on any other non-Profile tab, switch to Profile
      if (activeTab !== 'Profile') {
        handleTabPress('Profile');
        return true;
      }

      // 6. If on Profile tab, double-tap back within 2000ms to exit
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }

      lastBackPressRef.current = now;
      if (Platform.OS === 'android') {
        ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
      }
      return true;
    };

    const backSubscription = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
    return () => backSubscription.remove();
  }, [appState, updateModalVisible, subScreen, portalOverlayVisible, activeTab]);

  useEffect(() => {
    bootstrapApp();
    NotificationService.init().catch(() => { });

    // Prune installed/obsolete update APKs & re-attach to any running/completed native download
    UpdateService.autoPruneStorage().catch(() => { });
    UpdateService.syncNativeDownloadState().catch(() => { });

    // Listen for notification tap responses
    const unsubscribeNotification = NotificationService.registerResponseListener((action, version) => {
      if (action === 'INSTALL_UPDATE' && version) {
        UpdateService.installCachedApk(version).catch((err) => {
          Alert.alert('Install Failed', err?.message || 'Could not launch package installer.');
        });
      } else if (action === 'OPEN_UPDATE_MODAL') {
        setUpdateModalVisible(true);
        checkAppUpdates(true);
      }
    });

    // Handle cold launch from tapped notification
    NotificationService.checkColdLaunchResponse((action, version) => {
      if (action === 'INSTALL_UPDATE' && version) {
        UpdateService.installCachedApk(version).catch((err) => {
          Alert.alert('Install Failed', err?.message || 'Could not launch package installer.');
        });
      } else if (action === 'OPEN_UPDATE_MODAL') {
        setUpdateModalVisible(true);
        checkAppUpdates(true);
      }
    }).catch(() => { });

    checkAppUpdates();

    // Retry deferred lifetime ping on foreground resume (no-op unless acknowledged and not yet sent)
    const appStateSub = RNAppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        LifetimePingService.flushPendingPing().catch(() => { });
      }
    });

    return () => {
      unsubscribeNotification();
      appStateSub.remove();
    };
  }, []);

  const checkAppUpdates = async (forcePrompt = false) => {
    try {
      const info = await UpdateService.checkForUpdate();
      if (info.hasUpdate) {
        setUpdateInfo(info);
        await UpdateService.syncNativeDownloadState(info.latestVersion).catch(() => { });

        const snoozed = forcePrompt ? false : await UpdateService.isUpdateSnoozed(info.latestVersion);
        if (!snoozed) {
          setUpdateModalVisible(true);
        }

        // Silent prefetch only runs on unmetered Wi-Fi (even when snoozed); cellular waits for user approval
        if (!info.isCached && info.apkDownloadUrl && !UpdateService.isDownloading(info.latestVersion)) {
          const unmetered = await UpdateService.isUnmeteredConnection();
          if (unmetered) {
            UpdateService.prefetchUpdateSilently(info).then((downloaded) => {
              if (downloaded) {
                setUpdateInfo((prev) => (prev ? { ...prev, isCached: true } : prev));
              }
            });
          } else if (snoozed) {
            NotificationService.notifyUpdateAvailable(info.latestVersion, info.releaseName).catch(() => { });
          }
        }
      } else {
        setUpdateInfo(null);
        NotificationService.clearUpdateNotification().catch(() => { });
      }
    } catch (err) {
      console.log('Startup update check error:', err);
    }
  };

  const handleInstallCachedFromPill = useCallback(async (versionTag: string) => {
    if (versionTag) {
      try {
        await UpdateService.installCachedApk(versionTag, updateInfo?.apkSha256);
      } catch (e: any) {
        Alert.alert('Install Failed', e?.message || 'Could not open package installer.');
      }
    }
  }, [updateInfo?.apkSha256]);

  const resolveAuthAndEnterApp = async () => {
    try {
      const creds = await SecureStorageService.getCredentials();
      setCredentials(creds);

      if (creds) {
        const isBioEnabled = await SecureStorageService.isBiometricsEnabled();
        if (isBioEnabled) {
          setAppState('LOCKED');
        } else {
          await loadCacheAndLogin();
        }
      } else {
        setAppState('NEEDS_LOGIN');
      }
    } catch (e) {
      console.log('Bootstrap failed:', e);
      setAppState('NEEDS_LOGIN');
    }
  };

  const bootstrapApp = async () => {
    try {
      const acknowledged = await LifetimePingService.hasAcknowledged();
      if (!acknowledged) {
        setAppState('NEEDS_CONSENT');
        return;
      }

      LifetimePingService.flushPendingPing().catch(() => { });
      await resolveAuthAndEnterApp();
    } catch (e) {
      console.log('Consent check failed:', e);
      setAppState('NEEDS_CONSENT');
    }
  };

  const handleConsentAccepted = async () => {
    await LifetimePingService.acknowledgeConsent();
    await resolveAuthAndEnterApp();
    // Run PoW + network ping strictly after the UI transitions to avoid any button/frame stall
    setTimeout(() => {
      LifetimePingService.flushPendingPing().catch(() => { });
    }, 50);
  };

  const loadCacheAndLogin = async () => {
    // Batch-read all local startup caches in a single AsyncStorage.multiGet() call
    const {
      profile: cachedProfile,
      attendance: cachedAttendance,
      courses: cachedCourses,
      courseDetails: cachedDetails,
      timetable: cachedTimetable,
      lastSyncTime,
      attendanceBufferMode: cachedBufferMode,
    } = await CacheService.getStartupCache();

    if (cachedProfile) {
      setProfileData(cachedProfile);
    }
    if (cachedCourses && cachedCourses.length > 0) {
      setCourses(cachedCourses);
    } else if (cachedAttendance) {
      const mappedCourses = cachedAttendance.items.map(item => ({
        courseCode: item.courseCode,
        courseTitle: item.courseTitle,
        instructor: item.instructor,
        srsStatus: {
          midSemAvailable: !!item.srsStatus?.midSemAvailable,
          midSemUrl: item.srsStatus?.midSemUrl,
          endSemAvailable: !!item.srsStatus?.endSemAvailable,
          endSemUrl: item.srsStatus?.endSemUrl,
        }
      }));
      setCourses(mappedCourses);
    }
    if (cachedAttendance) {
      setAttendanceData(cachedAttendance);
    }
    if (cachedDetails) {
      setCourseDetails(cachedDetails);
    }
    if (cachedTimetable) {
      setTimetableData(cachedTimetable);
    }
    setAttendanceBufferMode(cachedBufferMode);

    setAppState('LOGGED_IN');

    // Trigger sync check (with 24h cooldown check using already-loaded timestamp)
    checkAndTriggerSync(lastSyncTime);
  };

  const checkAndTriggerSync = async (knownLastSync?: number) => {
    // Check sync cooldown
    const needsSync = await CacheService.isSyncCooledDown(knownLastSync);
    if (needsSync) {
      startSync('ALL');
    }
  };

  const finishSync = () => {
    setSyncActive(false);
    setRefreshing(false);
    if (syncResolverRef.current) {
      syncResolverRef.current();
      syncResolverRef.current = null;
    }
  };

  const startSync = async (scope: SyncScope = 'ALL', priorityCourseCode?: string, isUserInitiated = false): Promise<void> => {
    const creds = await SecureStorageService.getCredentials();
    if (!creds) {
      setAppState('NEEDS_LOGIN');
      finishSync();
      return;
    }
    setCredentials(creds);

    console.log(`Starting portal sync [scope: ${scope}${priorityCourseCode ? `, priority: ${priorityCourseCode}` : ''}]...`);
    syncScopeRef.current = scope;
    setSyncScope(scope);
    setSyncActive(true);

    try {
      if (scope === 'PROFILE') {
        const freshProfile = await HttpPortalClient.syncProfile();
        setProfileData(freshProfile);
      } else if (scope === 'COURSES') {
        const freshCourses = await HttpPortalClient.syncCourses({
          forceRefreshDetails: isUserInitiated,
        });
        setCourses(freshCourses.courses);
        if (freshCourses.courseDetails) {
          setCourseDetails((prev) => ({ ...prev, ...freshCourses.courseDetails }));
        }
      } else if (scope === 'ATTENDANCE') {
        const freshAttendance = await HttpPortalClient.syncAttendance();
        setAttendanceData(freshAttendance);
      } else if (scope === 'REPORTS') {
        await ReportsService.syncReports();
      } else if (scope === 'ALL') {
        // Show each section the moment it arrives instead of waiting for the slowest one
        await HttpPortalClient.syncAll({
          forceRefreshDetails: isUserInitiated,
          handlers: {
            onAttendance: setAttendanceData,
            onProfile: setProfileData,
            onCourses: (freshCourses, freshDetails) => {
              setCourses(freshCourses);
              setCourseDetails((prev) => ({ ...prev, ...freshDetails }));
            },
            onTimetable: setTimetableData,
          },
        });
      }
    } catch (httpErr: any) {
      console.warn(`[startSync] Direct HTTP sync for scope [${scope}] failed:`, httpErr);
    } finally {
      finishSync();
    }
  };

  const handleManualRefresh = async (scope: SyncScope = 'ATTENDANCE') => {
    setSyncScope(scope);
    setRefreshing(true);
    try {
      if (scope === 'ATTENDANCE') {
        const fresh = await HttpPortalClient.syncAttendance();
        setAttendanceData(fresh);
        return;
      }
      if (scope === 'REPORTS') {
        await ReportsService.syncReports();
        return;
      }
      if (scope === 'PROFILE') {
        const freshProfile = await HttpPortalClient.syncProfile();
        setProfileData(freshProfile);
        return;
      }
      if (scope === 'COURSES') {
        const freshCourses = await HttpPortalClient.syncCourses({ forceRefreshDetails: true });
        setCourses(freshCourses.courses);
        if (freshCourses.courseDetails) {
          setCourseDetails((prev) => ({ ...prev, ...freshCourses.courseDetails }));
        }
        return;
      }
      await startSync(scope, undefined, true);
    } catch (e: any) {
      console.warn('Manual HTTP refresh failed:', e);
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshMarks = async (courseCode: string) => {
    return HttpPortalClient.getCourseMarks(courseCode);
  };

  // Top level state callbacks
  const handleLoginSuccess = async () => {
    const creds = await SecureStorageService.getCredentials();
    setCredentials(creds);

    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      completeLogin();
      return;
    }

    Alert.alert(
      'Biometric Login',
      'Would you like to enable fingerprint/face authentication for faster secure unlock?',
      [
        { text: 'No', style: 'cancel', onPress: () => completeLogin() },
        {
          text: 'Yes',
          onPress: async () => {
            await SecureStorageService.setBiometricsEnabled(true);
            completeLogin();
          }
        }
      ]
    );
  };

  const completeLogin = async () => {
    setAppState('LOGGED_IN');
    startSync();
  };

  const handleUnlockSuccess = async () => {
    await loadCacheAndLogin();
  };

  const handleLogoutSuccess = () => {
    setProfileData(null);
    setAttendanceData(null);
    setCourses([]);
    setCourseDetails({});
    setTimetableData(null);
    setAttendanceBufferMode('true');
    setCredentials(null);
    setSubScreen(null);
    setPortalOverlayVisible(false);
    activeTabRef.current = 'Profile';
    previewTabRef.current = 'Profile';
    headerRef.current?.setPreviewTab('Profile');
    navBarRef.current?.setPreviewTab('Profile');
    setActiveTab('Profile');
    pagerRef.current?.setPageWithoutAnimation(0);
    setAppState('NEEDS_LOGIN');
  };

  const handleAttendanceBufferModeChange = useCallback((mode: AttendanceBufferMode) => {
    setAttendanceBufferMode(mode);
    CacheService.setAttendanceBufferMode(mode);
  }, []);

  const handleOpenSrs = (courseCode: string) => {
    const srsUrl = `https://shiksha.iiserb.ac.in/secure/studentSRS/${encodeURIComponent(courseCode)}`;
    setPortalTargetUrl(srsUrl);
    setPortalOverlayVisible(true);
  };

  const handleTabPress = useCallback((tab: TabName) => {
    setSubScreen(null);
    previewTabRef.current = tab;
    headerRef.current?.setPreviewTab(tab);
    navBarRef.current?.setPreviewTab(tab);

    if (activeTabRef.current === tab) {
      pagerRef.current?.setPageWithoutAnimation(getTabIndex(tab));
      setTabNonce((prev) => ({ ...prev, [tab]: (prev[tab] || 0) + 1 }));
      return;
    }

    activeTabRef.current = tab;
    pagerRef.current?.setPageWithoutAnimation(getTabIndex(tab));
    setActiveTab(tab);
  }, []);

  const isPagerScrollEnabled = subScreen === null && !portalOverlayVisible;

  const handlePageScroll = useCallback((e: any) => {
    const { position, offset } = e.nativeEvent;
    // Update only isolated header/bottom nav bar refs during swipes so tabs don't re-render
    const targetIndex = Math.round(position + offset);
    const nextTab = getTabFromIndex(targetIndex);
    if (nextTab !== previewTabRef.current) {
      previewTabRef.current = nextTab;
      headerRef.current?.setPreviewTab(nextTab);
      navBarRef.current?.setPreviewTab(nextTab);
    }
  }, []);

  const handlePageSelected = useCallback((e: any) => {
    const pageIndex = e.nativeEvent.position;
    const nextTab = getTabFromIndex(pageIndex);
    activeTabRef.current = nextTab;
    previewTabRef.current = nextTab;
    headerRef.current?.setPreviewTab(nextTab);
    navBarRef.current?.setPreviewTab(nextTab);
    setActiveTab((prev) => (prev === nextTab ? prev : nextTab));
  }, []);

  // Render entry layout based on State
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {appState === 'INITIALIZING' ? (
        <View style={styles.initializingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.initializingText}>Loading Shiksha Wrapper...</Text>
        </View>
      ) : appState === 'NEEDS_CONSENT' ? (
        <FirstLaunchConsentScreen onAccepted={handleConsentAccepted} />
      ) : appState === 'LOCKED' ? (
        <LockScreen onUnlock={handleUnlockSuccess} onResetToLogin={handleLogoutSuccess} />
      ) : appState === 'NEEDS_LOGIN' ? (
        <LoginScreen onSuccess={handleLoginSuccess} />
      ) : (
        <View style={[styles.container, { paddingTop: insets.top }]}>
          <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

          {/* Screen Content Area with Native Gesture PagerView & Blur Target */}
          <BlurTargetView ref={blurTargetRef} style={styles.content}>
            {/* Top Header (kept inside BlurTargetView so BlurTargetView bounds stay constant across subScreens) */}
            {!subScreen && <TabHeader ref={headerRef} activeTab={activeTab} syncActive={syncActive} />}

            {/*
          Native hardware-accelerated horizontal swipe pager.
          - offscreenPageLimit: 4 keeps all tab views mounted to eliminate pop-in and preserve scroll positions
          - scrollEnabled: dynamically locked on the Portal tab (so WebView captures touches) and during subscreen navigation
          - overScrollMode: enables native Android edge stretch and iOS spring bounce
        */}
            <PagerView
              ref={pagerRef}
              style={styles.pagerView}
              initialPage={getTabIndex(activeTab)}
              onPageScroll={handlePageScroll}
              onPageSelected={handlePageSelected}
              scrollEnabled={isPagerScrollEnabled}
              offscreenPageLimit={3}
              overScrollMode="always"
            >
              {/* Tab 0: Profile / Dashboard */}
              <View key="profile_page" style={styles.pageContainer}>
                {subScreen === 'academic_schedules' ? (
                  <AcademicSchedulesScreen onBack={() => setSubScreen(null)} />
                ) : subScreen === 'reports' ? (
                  <ReportsScreen
                    onBack={() => setSubScreen(null)}
                    onRefreshPortal={() => startSync('REPORTS', undefined, true)}
                    isSyncing={syncActive && syncScope === 'REPORTS'}
                  />
                ) : subScreen === 'timetable' ? (
                  <TimetableScreen
                    timetableData={timetableData}
                    attendanceData={attendanceData}
                    bufferMode={attendanceBufferMode}
                    courses={courses}
                    onTimetableChange={setTimetableData}
                    onRefresh={async () => {
                      const fresh = await HttpPortalClient.syncTimetable({
                        rollNumber: profileData?.roll,
                        forceRefresh: true,
                      });
                      setTimetableData(fresh);
                      return fresh;
                    }}
                    onBack={() => setSubScreen(null)}
                  />
                ) : (
                  <DashboardScreen
                    profileData={profileData}
                    onNavigateToTab={(tab) => handleTabPress(tab as TabName)}
                    onOpenAcademicSchedules={() => setSubScreen('academic_schedules')}
                    onOpenReports={() => setSubScreen('reports')}
                    onOpenTimetable={() => setSubScreen('timetable')}
                    onRefresh={() => handleManualRefresh('PROFILE')}
                    refreshing={refreshing && syncScope === 'PROFILE'}
                  />
                )}
              </View>

              {/* Tab 1: Attendance */}
              <View key="attendance_page" style={styles.pageContainer}>
                <AttendanceScreen
                  attendanceData={attendanceData}
                  bufferMode={attendanceBufferMode}
                  onBufferModeChange={handleAttendanceBufferModeChange}
                  onRefresh={() => handleManualRefresh('ATTENDANCE')}
                  refreshing={refreshing && syncScope === 'ATTENDANCE'}
                  isOffline={isOffline}
                />
              </View>

              {/* Tab 2: Courses */}
              <View key="courses_page" style={styles.pageContainer}>
                <CoursesScreen
                  courses={courses}
                  courseDetails={courseDetails}
                  onNavigateToTab={(tab) => handleTabPress(tab as TabName)}
                  onOpenSrs={handleOpenSrs}
                  onRefresh={() => handleManualRefresh('COURSES')}
                  refreshing={refreshing && syncScope === 'COURSES'}
                  onRefreshMarks={handleRefreshMarks}
                />
              </View>

              {/* Tab 3: Settings */}
              <View key="settings_page" style={styles.pageContainer}>
                <SettingsScreen
                  onLogout={handleLogoutSuccess}
                  onCredentialsUpdated={bootstrapApp}
                  onRefreshPortal={() => {
                    setProfileData(null);
                    setAttendanceData(null);
                    setCourses([]);
                    setCourseDetails({});
                    setTimetableData(null);
                    startSync('ALL', undefined, true);
                  }}
                  hasUpdate={!!updateInfo?.hasUpdate}
                  updateInfo={updateInfo}
                  onUpdateStatusChecked={(info) => {
                    if (info.hasUpdate) {
                      setUpdateInfo(info);
                    } else {
                      setUpdateInfo(null);
                    }
                  }}
                  onOpenUpdateModal={(info) => {
                    setUpdateInfo(info);
                    setUpdateModalVisible(true);
                  }}
                />
              </View>
            </PagerView>
          </BlurTargetView>

          {/* Bottom Gradient Scrim (Underneath Navigation Bar) */}
          <View
            style={[
              styles.bottomGradientWrapper,
              { height: insets.bottom + 96 }
            ]}
            pointerEvents="none"
          >
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
              <Defs>
                <SvgLinearGradient id="bottomNavScrim" x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop
                    offset="0%"
                    stopColor={isDark ? theme.colors.black : theme.colors.background}
                    stopOpacity="0"
                  />
                  <Stop
                    offset="30%"
                    stopColor={isDark ? theme.colors.black : theme.colors.background}
                    stopOpacity={isDark ? '0.25' : '0.35'}
                  />
                  <Stop
                    offset="65%"
                    stopColor={isDark ? theme.colors.black : theme.colors.background}
                    stopOpacity={isDark ? '0.70' : '0.78'}
                  />
                  <Stop
                    offset="100%"
                    stopColor={isDark ? theme.colors.black : theme.colors.background}
                    stopOpacity="0.95"
                  />
                </SvgLinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#bottomNavScrim)" />
            </Svg>
          </View>

          {/* Custom Floating Apple Liquid Glass Pill 4-Item Bottom Navigation Bar */}
          {!portalOverlayVisible && (
            <BottomNavBar
              ref={navBarRef}
              activeTab={activeTab}
              tabNonce={tabNonce}
              hasUpdate={!!updateInfo?.hasUpdate}
              bottomOffset={Math.max(16, insets.bottom + theme.layout.navBarBaseBottom)}
              blurTargetRef={blurTargetRef}
              onTabPress={handleTabPress}
            />
          )}

          {/* Hidden/overlay Portal WebView kept mounted for SRS links, PDF fallback, and logout cookie purge */}
          <View
            style={[
              styles.portalOverlay,
              { paddingTop: insets.top },
              !portalOverlayVisible && styles.portalOverlayHidden,
            ]}
            pointerEvents={portalOverlayVisible ? 'auto' : 'none'}
          >
            {portalOverlayVisible && (
              <View style={styles.portalOverlayHeader}>
                <TouchableOpacity
                  style={styles.portalBackButton}
                  onPress={() => {
                    const handledByWebview = portalWebviewRef.current?.handleBackPress();
                    if (!handledByWebview) {
                      setPortalOverlayVisible(false);
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Shiksha Portal</Text>
                <TouchableOpacity
                  style={styles.portalBackButton}
                  onPress={() => setPortalOverlayVisible(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close portal"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>
            )}
            <PortalWebviewScreen
              ref={portalWebviewRef}
              credentials={credentials}
              isActive={portalOverlayVisible}
              targetUrl={portalTargetUrl}
              onClearTargetUrl={() => setPortalTargetUrl(null)}
            />
          </View>
        </View>
      )}

      {(appState === 'LOGGED_IN' || appState === 'NEEDS_LOGIN') && (
        <BackgroundDownloadPill
          versionTag={updateInfo?.latestVersion || ''}
          onPressInstall={handleInstallCachedFromPill}
        />
      )}

      <UpdateModal
        visible={updateModalVisible && (appState === 'LOGGED_IN' || appState === 'NEEDS_LOGIN')}
        updateInfo={updateInfo}
        onClose={() => setUpdateModalVisible(false)}
        onSnooze={() => { }}
        onDownloadCompleted={() => {
          setUpdateInfo((prev) => (prev ? { ...prev, isCached: true } : prev));
        }}
      />
    </View>
  );
}

const createStyles = (Theme: AppTheme) => ({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  initializingContainer: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  initializingText: {
    color: Theme.colors.textSecondary,
    fontSize: 14,
    marginTop: 16,
  },
  header: {
    height: 56,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: Theme.spacing.padding,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold' as const,
    color: Theme.colors.textPrimary,
  },
  syncSpinner: {
    padding: 4,
  },
  content: {
    flex: 1,
  },
  bottomGradientWrapper: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 40,
  },
  navBarWrapper: {
    position: 'absolute' as const,
    bottom: 24,
    left: 0,
    right: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: 'transparent',
    zIndex: 50,
  },
  navBarContainer: {
    width: 312,
    maxWidth: '90%' as const,
    borderRadius: Theme.radii.pill,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: Theme.isDark ? 0.45 : 0.14,
    shadowRadius: 20,
    elevation: 12,
  },
  navBar: {
    flexDirection: 'row' as const,
    backgroundColor: Platform.OS === 'ios' ? Theme.colors.navGlassIos : Theme.colors.navGlassAndroid,
    borderRadius: Theme.radii.pill,
    height: Theme.layout.navBarHeight,
    width: '100%' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 7,
    gap: 4,
    borderWidth: 1,
    borderColor: Theme.colors.borderGlass,
    overflow: 'hidden' as const,
  },
  navItem: {
    flex: 1,
    height: 52,
    borderRadius: Theme.radii.pill,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  activeNavItem: {
    backgroundColor: Theme.colors.primaryStrong,
    borderWidth: 1,
    borderColor: Theme.colors.borderFocus,
  },
  portalOverlay: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Theme.colors.background,
    zIndex: 60,
  },
  portalOverlayHidden: {
    opacity: 0,
    width: 0,
    height: 0,
    overflow: 'hidden' as const,
  },
  portalOverlayHeader: {
    height: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  portalBackButton: {
    width: 36,
    height: 36,
    borderRadius: Theme.radii.icon,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    backgroundColor: Theme.colors.surfaceGlass,
  },
  iconContainer: {
    position: 'relative' as const,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  badgeDot: {
    position: 'absolute' as const,
    top: -1,
    right: -2,
    width: 6,
    height: 6,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.warning,
    borderWidth: 0,
    borderColor: Theme.colors.surface,
  },
  pagerView: {
    flex: 1,
  },
  pageContainer: {
    flex: 1,
  },
});
