import { Easing, interpolate } from "remotion";
export const FPS = 60;
// One switch controls both composition dimensions. CSS lives in a 1920×1080 design space.
export const RESOLUTION_SCALE = 1;
export const WIDTH = 1920 * RESOLUTION_SCALE;
export const HEIGHT = 1080 * RESOLUTION_SCALE;
export const TOTAL_FRAMES = 3180;
export const EASE_EXPO_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_DRIFT = Easing.bezier(0.22, 1, 0.36, 1);
export const EASE_MOVE = Easing.bezier(0.65, 0, 0.35, 1);
export const SPRING_CRISP = { damping: 24, stiffness: 180, mass: 0.9 };
export const shots = [
  { id: "wake", start: 0, duration: 240 },
  { id: "auth", start: 240, duration: 360 },
  { id: "cascade", start: 600, duration: 480 },
  { id: "whatif", start: 1080, duration: 480 },
  { id: "marks", start: 1560, duration: 420 },
  { id: "export", start: 1980, duration: 360 },
  { id: "identity", start: 2340, duration: 300 },
  { id: "architecture", start: 2640, duration: 240 },
  { id: "lockup", start: 2880, duration: 300 },
] as const;
export const QA_FRAMES = [
  120, 320, 440, 680, 860, 1000, 1180, 1390, 1490, 1740, 2060, 2210, 2430, 2570,
  2760, 3000,
];
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const progress = (
  f: number,
  start: number,
  duration: number,
  ease = EASE_EXPO_OUT,
) => ease(clamp((f - start) / duration));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const tween = (
  f: number,
  range: [number, number],
  values: [number, number],
  ease = EASE_EXPO_OUT,
) =>
  interpolate(f, range, values, {
    easing: ease,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
export const COLORS = {
  violet: "#8B7CF6",
  emerald: "#34D399",
  rose: "#F43F5E",
  text: "#F4F5F7",
  muted: "#8A8F9A",
};
