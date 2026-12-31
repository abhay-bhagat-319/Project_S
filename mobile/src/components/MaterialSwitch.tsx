import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../context/ThemeContext';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

export interface MaterialSwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  /** Icon rendered inside the thumb when ON. Defaults to M3 checkmark. Set to `false` to hide. */
  activeIcon?: IoniconName | false;
  /** Optional icon rendered inside the thumb when OFF. Shows a larger 24dp handle when provided. */
  inactiveIcon?: IoniconName;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  /** Disable subtle selection haptic feedback when toggled. */
  disableHaptics?: boolean;
}

// Material 3 Switch geometry (dp)
const TRACK_WIDTH = 52;
const TRACK_HEIGHT = 32;
const BORDER_WIDTH = 2;
const THUMB_OFF_NO_ICON = 16;
const THUMB_ON = 24;
const THUMB_PRESSED = 28;
const CENTER_OFF_X = 16;
const CENTER_ON_X = 36;
const TRACK_CENTER_Y = TRACK_HEIGHT / 2;

export const MaterialSwitch: React.FC<MaterialSwitchProps> = ({
  value,
  onValueChange,
  disabled = false,
  activeIcon = 'checkmark',
  inactiveIcon,
  accessibilityLabel,
  style,
  disableHaptics = false,
}) => {
  const { theme } = useTheme();
  const progress = useRef(new Animated.Value(value ? 1 : 0)).current;
  const pressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: value ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, progress]);

  const handlePressIn = () => {
    if (disabled) return;
    Animated.timing(pressAnim, {
      toValue: 1,
      duration: 100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  };

  const handlePressOut = () => {
    Animated.timing(pressAnim, {
      toValue: 0,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  };

  const handlePress = () => {
    if (disabled) return;
    if (!disableHaptics) {
      Haptics.selectionAsync().catch(() => {});
    }
    onValueChange(!value);
  };

  const hasInactiveIcon = Boolean(inactiveIcon);
  const offSize = hasInactiveIcon ? THUMB_ON : THUMB_OFF_NO_ICON;

  // Base handle diameter morphs between offSize and THUMB_ON, then subtly expands on press
  const baseThumbSize = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [offSize, THUMB_ON],
  });
  const pressGrowth = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, THUMB_PRESSED - THUMB_ON],
  });
  const thumbSize = Animated.add(baseThumbSize, pressGrowth);
  const halfThumb = Animated.multiply(thumbSize, 0.5);

  const thumbCenterX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [CENTER_OFF_X, CENTER_ON_X],
  });

  // Inside borderBox (which has BORDER_WIDTH padding on all sides), subtract BORDER_WIDTH
  const thumbLeft = Animated.subtract(thumbCenterX, halfThumb);
  const thumbTop = Animated.subtract(TRACK_CENTER_Y, halfThumb);
  const thumbRadius = halfThumb;

  const trackBackgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [theme.colors.switchTrackOff, theme.colors.primary],
  });

  const trackBorderColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [theme.colors.switchOutline, theme.colors.primary],
  });

  const thumbColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [theme.colors.switchThumbOff, theme.colors.switchThumbOn],
  });

  const onIconOpacity = progress.interpolate({
    inputRange: [0.35, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  const offIconOpacity = progress.interpolate({
    inputRange: [0, 0.65],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const activeIconColor = theme.colors.switchOnIcon;
  const inactiveIconColor = theme.colors.switchOffIcon;

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      style={[styles.wrapper, disabled && styles.disabled, style]}
    >
      <Animated.View
        style={[
          styles.track,
          {
            backgroundColor: trackBackgroundColor,
            borderColor: trackBorderColor,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.thumb,
            {
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbRadius,
              backgroundColor: thumbColor,
              // Subtract BORDER_WIDTH so coordinates stay relative to the outer 52x32 track
              left: Animated.subtract(thumbLeft, BORDER_WIDTH),
              top: Animated.subtract(thumbTop, BORDER_WIDTH),
            },
          ]}
        >
          {activeIcon !== false && (
            <Animated.View style={[styles.iconWrap, { opacity: onIconOpacity }]}>
              <Ionicons name={activeIcon} size={14} color={activeIconColor} />
            </Animated.View>
          )}
          {inactiveIcon && (
            <Animated.View style={[styles.iconWrap, { opacity: offIconOpacity }]}>
              <Ionicons name={inactiveIcon} size={14} color={inactiveIconColor} />
            </Animated.View>
          )}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.45,
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    borderWidth: BORDER_WIDTH,
    justifyContent: 'center',
    overflow: 'visible',
  },
  thumb: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrap: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default MaterialSwitch;
