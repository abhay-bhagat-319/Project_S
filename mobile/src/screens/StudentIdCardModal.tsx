import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import Svg, { Line, Path } from 'react-native-svg';
import type SvgType from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import StudentIdCardSvg, {
  getIdCardDimensions,
  IdCardSide,
} from '../components/StudentIdCardSvg';
import {
  CacheService,
  DEFAULT_STUDENT_ID_PREFS,
  ProfileData,
  StudentIdCardPrefs,
} from '../services/CacheService';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const SIG_PAD_W = 226;
const SIG_PAD_H = 80;

interface StudentIdCardModalProps {
  visible: boolean;
  profileData: ProfileData;
  onClose: () => void;
  onRefreshProfile?: () => Promise<void>;
  refreshing?: boolean;
}

export default function StudentIdCardModal({
  visible,
  profileData,
  onClose,
  onRefreshProfile,
  refreshing = false,
}: StudentIdCardModalProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs] = useState<StudentIdCardPrefs>(DEFAULT_STUDENT_ID_PREFS);
  const [activeSide, setActiveSide] = useState<IdCardSide>('front');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [activeStroke, setActiveStroke] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [exportBusy, setExportBusy] = useState<'share' | 'save' | null>(null);

  const frontSvgRef = useRef<SvgType>(null);
  const backSvgRef = useRef<SvgType>(null);
  const bothSvgRef = useRef<SvgType>(null);
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const closeOpacityAnim = useRef(new Animated.Value(1)).current;
  const closeSlideAnim = useRef(new Animated.Value(0)).current;
  const cardEnterAnim = useRef(new Animated.Value(1)).current;
  const chromeTopAnim = useRef(new Animated.Value(1)).current;
  const chromeBottomAnim = useRef(new Animated.Value(1)).current;
  const flipAnim = useRef(new Animated.Value(0)).current;
  const openingAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const activeStrokeRef = useRef('');
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    CacheService.getStudentIdPrefs().then((loaded) => {
      if (!mounted) return;
      setPrefs(loaded);
    });

    openingAnimRef.current?.stop();
    setActiveSide('front');
    setCustomizeOpen(false);

    backdropAnim.setValue(0);
    closeOpacityAnim.setValue(1);
    closeSlideAnim.setValue(0);
    cardEnterAnim.setValue(0);
    flipAnim.setValue(1);
    chromeTopAnim.setValue(0);
    chromeBottomAnim.setValue(0);

    const anim = Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(50),
        Animated.parallel([
          Animated.spring(cardEnterAnim, {
            toValue: 1,
            stiffness: 84,
            damping: 16,
            mass: 1.35,
            useNativeDriver: true,
          }),
          Animated.spring(flipAnim, {
            toValue: 0,
            stiffness: 80,
            damping: 16,
            mass: 1.35,
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.sequence([
        Animated.delay(560),
        Animated.stagger(110, [
          Animated.spring(chromeTopAnim, {
            toValue: 1,
            stiffness: 150,
            damping: 20,
            mass: 1.0,
            useNativeDriver: true,
          }),
          Animated.spring(chromeBottomAnim, {
            toValue: 1,
            stiffness: 145,
            damping: 20,
            mass: 1.0,
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    openingAnimRef.current = anim;
    anim.start();

    return () => {
      mounted = false;
      anim.stop();
    };
  }, [visible]);

  const updatePrefs = (patch: Partial<StudentIdCardPrefs>) => {
    const next: StudentIdCardPrefs = { ...prefsRef.current, ...patch };
    setPrefs(next);
    prefsRef.current = next;
    CacheService.saveStudentIdPrefs(next);
  };

  const handleClose = () => {
    if (exportBusy) return;
    openingAnimRef.current?.stop();
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(closeOpacityAnim, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(closeSlideAnim, {
        toValue: 22,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
    });
  };

  const flipToSide = (targetSide: 'front' | 'back') => {
    setActiveSide(targetSide);
    Animated.spring(flipAnim, {
      toValue: targetSide === 'back' ? 1 : 0,
      stiffness: 125,
      damping: 18,
      mass: 1.05,
      useNativeDriver: true,
    }).start();
  };

  const handleFlipToggle = () => {
    if (activeSide === 'both') return;
    flipToSide(activeSide === 'front' ? 'back' : 'front');
  };

  const handleSelectSide = (nextSide: IdCardSide) => {
    if (nextSide === activeSide) return;
    if (nextSide === 'both') {
      setActiveSide('both');
      return;
    }
    if (activeSide === 'both') {
      flipAnim.setValue(nextSide === 'back' ? 1 : 0);
      setActiveSide(nextSide);
      return;
    }
    flipToSide(nextSide);
  };

  const sigPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        setIsDrawing(true);
        const { locationX, locationY } = evt.nativeEvent;
        const x = Math.max(0, Math.min(SIG_PAD_W, locationX));
        const y = Math.max(0, Math.min(SIG_PAD_H, locationY));
        const d = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
        activeStrokeRef.current = d;
        setActiveStroke(d);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const x = Math.max(0, Math.min(SIG_PAD_W, locationX));
        const y = Math.max(0, Math.min(SIG_PAD_H, locationY));
        const d = `${activeStrokeRef.current} L ${x.toFixed(1)} ${y.toFixed(1)}`;
        activeStrokeRef.current = d;
        setActiveStroke(d);
      },
      onPanResponderRelease: () => {
        const finished = activeStrokeRef.current;
        activeStrokeRef.current = '';
        setActiveStroke('');
        setIsDrawing(false);
        if (finished && finished.includes(' L ')) {
          updatePrefs({
            signaturePaths: [...prefsRef.current.signaturePaths, finished],
          });
        }
      },
      onPanResponderTerminate: () => {
        activeStrokeRef.current = '';
        setActiveStroke('');
        setIsDrawing(false);
      },
    })
  ).current;

  const dims = useMemo(() => getIdCardDimensions(activeSide), [activeSide]);

  const previewSize = useMemo(() => {
    const maxW = Math.max(260, SCREEN_WIDTH - 28);
    const maxH = activeSide === 'both' ? Math.round(SCREEN_HEIGHT * 0.58) : Math.round(SCREEN_HEIGHT * 0.42);
    const aspect = dims.viewWidth / dims.viewHeight;
    let width = maxW;
    let height = Math.round(width / aspect);
    if (height > maxH) {
      height = maxH;
      width = Math.round(height * aspect);
    }
    return { width, height };
  }, [activeSide, dims.viewWidth, dims.viewHeight]);

  const rasterizeIdCardPng = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const svg =
        activeSide === 'front'
          ? frontSvgRef.current
          : activeSide === 'back'
            ? backSvgRef.current
            : bothSvgRef.current;
      if (!svg) {
        reject(new Error('Digital ID preview is still rendering.'));
        return;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out rendering ID card PNG.'));
        }
      }, 6000);

      svg.toDataURL(
        (base64) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (!base64) {
            reject(new Error('Generated image data was empty.'));
            return;
          }
          resolve(base64);
        },
        {
          width: dims.exportWidth,
          height: dims.exportHeight,
        }
      );
    });

  const handleSharePng = async () => {
    if (exportBusy) return;
    setExportBusy('share');
    try {
      const base64 = await rasterizeIdCardPng();
      const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!baseDir) throw new Error('Local storage directory is unavailable.');
      const fileUri = `${baseDir}ProjectS_ID_${profileData.roll || 'Student'}_${activeSide}.png`;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const available = await Sharing.isAvailableAsync();
      if (!available) throw new Error('Native sharing is unavailable on this device.');
      await Sharing.shareAsync(fileUri, {
        mimeType: 'image/png',
        dialogTitle: 'Share Digital Student ID',
        UTI: 'public.png',
      });
    } catch (e: any) {
      Alert.alert('Share Failed', e?.message || 'Unable to export ID card image.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleSavePng = async () => {
    if (exportBusy) return;
    setExportBusy('save');
    try {
      const base64 = await rasterizeIdCardPng();
      const rollSlug = (profileData.roll || 'Student').replace(/[^a-zA-Z0-9_-]/g, '');
      const fileName = `IISERB_ID_${rollSlug}_${activeSide}`;
      if (Platform.OS === 'android') {
        const initialUri =
          FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Pictures');
        const perm =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(
            initialUri
          );
        if (!perm.granted) return;

        const createdUri =
          await FileSystem.StorageAccessFramework.createFileAsync(
            perm.directoryUri,
            fileName,
            'image/png'
          );
        await FileSystem.writeAsStringAsync(createdUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        Alert.alert('ID Card Saved', `Saved "${fileName}.png" (${dims.exportWidth}×${dims.exportHeight}px).`);
      } else {
        const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
        if (!baseDir) throw new Error('Storage unavailable.');
        const fileUri = `${baseDir}${fileName}.png`;
        await FileSystem.writeAsStringAsync(fileUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await Sharing.shareAsync(fileUri, {
          mimeType: 'image/png',
          dialogTitle: 'Save Digital ID Image',
          UTI: 'public.png',
        });
      }
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Unable to save ID card image.');
    } finally {
      setExportBusy(null);
    }
  };

  const missingExtraFields =
    !profileData.dob || !profileData.bloodGroup || !profileData.emergencyContact || !profileData.photoBase64;

  const frontRotateY = flipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const backRotateY = flipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-180deg', '0deg'],
  });
  const frontFaceVisibleOpacity = flipAnim.interpolate({
    inputRange: [0, 0.499, 0.5, 1],
    outputRange: [1, 1, 0, 0],
    extrapolate: 'clamp',
  });
  const backFaceVisibleOpacity = flipAnim.interpolate({
    inputRange: [0, 0.499, 0.5, 1],
    outputRange: [0, 0, 1, 1],
    extrapolate: 'clamp',
  });
  const enterCardOpacity = cardEnterAnim.interpolate({
    inputRange: [0, 0.16, 1],
    outputRange: [0, 1, 1],
    extrapolate: 'clamp',
  });
  const frontFaceOpacity = Animated.multiply(frontFaceVisibleOpacity, enterCardOpacity);
  const backFaceOpacity = Animated.multiply(backFaceVisibleOpacity, enterCardOpacity);

  const frontShadeOpacity = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.22, 0.22],
    extrapolate: 'clamp',
  });
  const backShadeOpacity = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.22, 0.22, 0],
    extrapolate: 'clamp',
  });
  const cardFlipScale = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.93, 1],
    extrapolate: 'clamp',
  });
  const enterCardScale = cardEnterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.78, 1],
  });
  const combinedCardScale = Animated.multiply(enterCardScale, cardFlipScale);
  const enterCardY = cardEnterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [108, 0],
  });
  const enterCardRotateX = cardEnterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['20deg', '0deg'],
  });
  const enterCardRotateZ = cardEnterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-4.5deg', '0deg'],
  });

  const chromeTopTranslateY = chromeTopAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [14, 0],
  });
  const chromeTopScale = chromeTopAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1],
  });
  const chromeBottomTranslateY = chromeBottomAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const chromeBottomScale = chromeBottomAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1],
  });
  const closeOverlayScale = closeOpacityAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
    extrapolate: 'clamp',
  });
  const cardCornerRadius = Math.round((previewSize.width * theme.radii.idCard) / 1000);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View style={styles.modalOverlay}>
        <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]} />

        <Animated.View
          style={[
            styles.overlayContent,
            {
              opacity: closeOpacityAnim,
              transform: [{ translateY: closeSlideAnim }, { scale: closeOverlayScale }],
              paddingTop: Math.max(insets.top + 10, 22),
              paddingBottom: Math.max(insets.bottom + 14, 20),
            },
          ]}
        >
          <ScrollView
            scrollEnabled={!isDrawing}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => {
                if (!isDrawing && !exportBusy) handleClose();
              }}
              style={styles.dismissStage}
            >
              {/* Action Icons settle directly above card right after card lands */}
              <Animated.View
                style={[
                  styles.cardTopBar,
                  {
                    width: previewSize.width,
                    opacity: chromeTopAnim,
                    transform: [{ translateY: chromeTopTranslateY }, { scale: chromeTopScale }],
                  },
                ]}
                onStartShouldSetResponder={() => true}
              >
                <View style={styles.topLeftIcons}>
                  <TouchableOpacity
                    onPress={handleSharePng}
                    disabled={!!exportBusy}
                    style={styles.topIconBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Share ID card PNG"
                  >
                    {exportBusy === 'share' ? (
                      <ActivityIndicator size="small" color={theme.colors.textPrimary} />
                    ) : (
                      <Ionicons name="share-social-outline" size={24} color={theme.colors.textPrimary} />
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleSavePng}
                    disabled={!!exportBusy}
                    style={styles.topIconBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Download ID card PNG"
                  >
                    {exportBusy === 'save' ? (
                      <ActivityIndicator size="small" color={theme.colors.textPrimary} />
                    ) : (
                      <Ionicons name="download-outline" size={24} color={theme.colors.textPrimary} />
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setCustomizeOpen((prev) => !prev)}
                    disabled={!!exportBusy}
                    style={styles.topIconBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Edit ID card details and signature"
                  >
                    <Ionicons name="create-outline" size={24} color={theme.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  onPress={handleClose}
                  style={styles.topIconBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Close ID card viewer"
                >
                  <Ionicons name="close" size={28} color={theme.colors.textPrimary} />
                </TouchableOpacity>
              </Animated.View>

              {/* Card Vector Preview */}
              <TouchableOpacity
                activeOpacity={1}
                disabled={activeSide === 'both' || !!exportBusy}
                onPress={handleFlipToggle}
                style={styles.cardStage}
              >
                {activeSide === 'both' ? (
                  <View style={styles.cardShadowFrame}>
                    <StudentIdCardSvg
                      ref={bothSvgRef}
                      profile={profileData}
                      prefs={prefs}
                      side="both"
                      width={previewSize.width}
                      height={previewSize.height}
                      idPrefix="modal_idcard_both"
                    />
                  </View>
                ) : (
                  <View
                    style={[
                      styles.doubleCardStage,
                      {
                        width: previewSize.width,
                        height: previewSize.height,
                      },
                    ]}
                  >
                    {/* Front Face (0deg -> 180deg) */}
                    <Animated.View
                      renderToHardwareTextureAndroid={true}
                      shouldRasterizeIOS={true}
                      style={[
                        styles.cardFace,
                        {
                          opacity: frontFaceOpacity,
                          transform: [
                            { perspective: 1150 },
                            { translateY: enterCardY },
                            { scale: combinedCardScale },
                            { rotateX: enterCardRotateX },
                            { rotateZ: enterCardRotateZ },
                            { rotateY: frontRotateY },
                          ],
                        },
                      ]}
                    >
                      <StudentIdCardSvg
                        ref={frontSvgRef}
                        profile={profileData}
                        prefs={prefs}
                        side="front"
                        width={previewSize.width}
                        height={previewSize.height}
                        idPrefix="modal_idcard_front"
                      />
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.cardShadeOverlay,
                          { borderRadius: cardCornerRadius, opacity: frontShadeOpacity },
                        ]}
                      />
                    </Animated.View>

                    {/* Back Face (-180deg -> 0deg) */}
                    <Animated.View
                      renderToHardwareTextureAndroid={true}
                      shouldRasterizeIOS={true}
                      style={[
                        styles.cardFace,
                        styles.cardBackLayer,
                        {
                          opacity: backFaceOpacity,
                          transform: [
                            { perspective: 1150 },
                            { translateY: enterCardY },
                            { scale: combinedCardScale },
                            { rotateX: enterCardRotateX },
                            { rotateZ: enterCardRotateZ },
                            { rotateY: backRotateY },
                          ],
                        },
                      ]}
                    >
                      <StudentIdCardSvg
                        ref={backSvgRef}
                        profile={profileData}
                        prefs={prefs}
                        side="back"
                        width={previewSize.width}
                        height={previewSize.height}
                        idPrefix="modal_idcard_back"
                      />
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.cardShadeOverlay,
                          { borderRadius: cardCornerRadius, opacity: backShadeOpacity },
                        ]}
                      />
                    </Animated.View>
                  </View>
                )}
                {activeSide !== 'both' && (
                  <Animated.Text
                    style={[
                      styles.flipHint,
                      {
                        opacity: chromeBottomAnim,
                        transform: [{ translateY: chromeBottomTranslateY }],
                      },
                    ]}
                  >
                    Tap card to flip to {activeSide === 'front' ? 'back' : 'front'}
                  </Animated.Text>
                )}
              </TouchableOpacity>

              {/* Front / Back / Front + Back Switcher settles below card */}
              <Animated.View
                style={[
                  styles.sideTrack,
                  {
                    opacity: chromeBottomAnim,
                    transform: [
                      { translateY: chromeBottomTranslateY },
                      { scale: chromeBottomScale },
                    ],
                  },
                ]}
                onStartShouldSetResponder={() => true}
              >
                {(
                  [
                    { key: 'front', label: 'Front' },
                    { key: 'back', label: 'Back' },
                    { key: 'both', label: 'Front + Back' },
                  ] as const
                ).map((tab) => {
                  const selected = activeSide === tab.key;
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      style={[styles.sidePill, selected && styles.sidePillActive]}
                      activeOpacity={0.8}
                      disabled={!!exportBusy}
                      onPress={() => handleSelectSide(tab.key)}
                    >
                      <Text style={[styles.sidePillText, selected && styles.sidePillTextActive]}>
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </Animated.View>

              {/* Sync Nudge if cached before new fields were persisted */}
              {missingExtraFields && onRefreshProfile && (
                <Animated.View
                  style={[
                    styles.syncNudge,
                    {
                      opacity: chromeBottomAnim,
                      transform: [{ translateY: chromeBottomTranslateY }],
                    },
                  ]}
                  onStartShouldSetResponder={() => true}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.syncNudgeTitle}>Incomplete cached ID fields</Text>
                    <Text style={styles.syncNudgeSub}>
                      Sync profile once to load DOB, blood group, photo & emergency contact from Shiksha.
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.syncNowBtn}
                    disabled={refreshing}
                    activeOpacity={0.8}
                    onPress={onRefreshProfile}
                  >
                    {refreshing ? (
                      <ActivityIndicator size="small" color={theme.colors.textPrimary} />
                    ) : (
                      <Text style={styles.syncNowText}>Sync</Text>
                    )}
                  </TouchableOpacity>
                </Animated.View>
              )}

              {/* Customize Panel toggled from top-left Edit icon */}
              {customizeOpen && (
                <View style={styles.customizeBox} onStartShouldSetResponder={() => true}>
                  {/* Valid Upto Field */}
                  <Text style={styles.fieldLabel}>Valid Upto Display</Text>
                  <View style={styles.optionRow}>
                    {(
                      [
                        { key: 'refer', label: 'Refer original ID' },
                        { key: 'blank', label: 'Leave Blank' },
                      ] as const
                    ).map((opt) => (
                      <TouchableOpacity
                        key={opt.key}
                        style={[
                          styles.optionChip,
                          prefs.validUptoMode === opt.key && styles.optionChipActive,
                        ]}
                        onPress={() => updatePrefs({ validUptoMode: opt.key })}
                      >
                        <Text
                          style={[
                            styles.optionChipText,
                            prefs.validUptoMode === opt.key && styles.optionChipTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {/* Touch Signature Pad */}
                  <View style={styles.sigHeaderRow}>
                    <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>
                      Your Signature (optional)
                    </Text>
                    <View style={styles.sigBtns}>
                      <TouchableOpacity
                        style={styles.sigActionBtn}
                        disabled={prefs.signaturePaths.length === 0}
                        onPress={() =>
                          updatePrefs({
                            signaturePaths: prefs.signaturePaths.slice(0, -1),
                          })
                        }
                      >
                        <Text
                          style={[
                            styles.sigActionText,
                            prefs.signaturePaths.length === 0 && { opacity: 0.4 },
                          ]}
                        >
                          Undo
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.sigActionBtn}
                        disabled={prefs.signaturePaths.length === 0}
                        onPress={() => updatePrefs({ signaturePaths: [] })}
                      >
                        <Text
                          style={[
                            styles.sigActionText,
                            prefs.signaturePaths.length === 0 && { opacity: 0.4 },
                          ]}
                        >
                          Clear
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View style={styles.sigPadWrapper} {...sigPanResponder.panHandlers}>
                    <Svg
                      width={SIG_PAD_W}
                      height={SIG_PAD_H}
                      viewBox={`0 0 ${SIG_PAD_W} ${SIG_PAD_H}`}
                    >
                      <Line
                        x1={12}
                        y1={SIG_PAD_H - 14}
                        x2={SIG_PAD_W - 12}
                        y2={SIG_PAD_H - 14}
                        stroke={withAlpha(theme.colors.textPrimary, 0.16)}
                        strokeWidth={1}
                        strokeDasharray="4 4"
                      />
                      {prefs.signaturePaths.map((d, i) => (
                        <Path
                          key={`pad-${i}`}
                          d={d}
                          fill="none"
                          stroke={theme.colors.info}
                          strokeWidth={2.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}
                      {!!activeStroke && (
                        <Path
                          d={activeStroke}
                          fill="none"
                          stroke={theme.colors.info}
                          strokeWidth={2.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                    </Svg>
                    {prefs.signaturePaths.length === 0 && !activeStroke && (
                      <Text style={styles.sigPlaceholder} pointerEvents="none">
                        Draw signature here
                      </Text>
                    )}
                  </View>
                </View>
              )}
            </TouchableOpacity>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  modalOverlay: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Theme.colors.overlayHeavy,
  },
  overlayContent: {
    flex: 1,
  },
  cardTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 12,
  },
  topLeftIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  topIconBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dismissStage: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardStage: {
    alignItems: 'center',
  },
  doubleCardStage: {
    position: 'relative',
  },
  cardFace: {
    width: '100%',
    height: '100%',
    backfaceVisibility: 'hidden',
  },
  cardBackLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  cardShadeOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Theme.colors.black,
  },
  cardShadowFrame: {
    borderRadius: Theme.radii.lg,
    shadowColor: Theme.colors.black,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 10,
  },
  flipHint: {
    color: withAlpha(Theme.colors.onPrimary, 0.78),
    fontSize: 12,
    marginTop: 12,
  },
  sideTrack: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 340,
    marginTop: 18,
    padding: 4,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.onPrimary, 0.14),
    gap: 4,
  },
  sidePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
    alignItems: 'center',
  },
  sidePillActive: {
    backgroundColor: Theme.colors.primary,
  },
  sidePillText: {
    color: withAlpha(Theme.colors.onPrimary, 0.82),
    fontSize: 12,
    fontWeight: '600',
  },
  sidePillTextActive: {
    color: Theme.colors.onPrimary,
    fontWeight: '700',
  },
  syncNudge: {
    width: '100%',
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    padding: 12,
    borderRadius: Theme.radii.widget,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.45),
  },
  syncNudgeTitle: {
    color: Theme.colors.lavender,
    fontSize: 12,
    fontWeight: '700',
  },
  syncNudgeSub: {
    color: Theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  syncNowBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.primary,
  },
  syncNowText: {
    color: Theme.colors.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  customizeBox: {
    width: '100%',
    maxWidth: 360,
    marginTop: 16,
    padding: 14,
    borderRadius: Theme.radii.widget,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.borderStrong,
  },
  fieldLabel: {
    color: Theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
  },
  optionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  optionChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.canvas,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
  },
  optionChipActive: {
    backgroundColor: Theme.isDark ? Theme.colors.primaryDeep : Theme.colors.primarySoft,
    borderColor: Theme.colors.primary,
  },
  optionChipText: {
    color: Theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  optionChipTextActive: {
    color: Theme.colors.lavender,
    fontWeight: '700',
  },
  sigHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sigBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  sigActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.pill,
    backgroundColor: Theme.colors.surfaceRaised,
  },
  sigActionText: {
    color: Theme.colors.lavender,
    fontSize: 11,
    fontWeight: '600',
  },
  sigPadWrapper: {
    width: SIG_PAD_W,
    height: SIG_PAD_H,
    alignSelf: 'center',
    backgroundColor: Theme.colors.textDark,
    borderRadius: Theme.radii.lg,
    borderWidth: 1,
    borderColor: Theme.colors.primaryBorder,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sigPlaceholder: {
    position: 'absolute',
    color: withAlpha(Theme.colors.onPrimary, 0.35),
    fontSize: 12,
    fontStyle: 'italic',
  },
});
