import React from "react";
import { useCurrentFrame } from "remotion";
import { lerp, progress, EASE_DRIFT } from "../timeline";
export type Pose = {
  x: number;
  y: number;
  scale: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
};
const base: Pose = {
  x: 0,
  y: 0,
  scale: 1,
  rotateX: 19,
  rotateY: -14,
  rotateZ: -16,
};
export const CameraStage: React.FC<{
  children: React.ReactNode;
  duration: number;
  from?: Partial<Pose>;
  to?: Partial<Pose>;
}> = ({ children, duration, from = {}, to = {} }) => {
  const f = useCurrentFrame();
  const p = progress(f, 0, duration, EASE_DRIFT),
    a = { ...base, ...from },
    b = { ...a, ...to };
  const v = Object.fromEntries(
    Object.keys(a).map((k) => [
      k,
      lerp(a[k as keyof Pose], b[k as keyof Pose], p),
    ]),
  ) as Pose;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        perspective: 1400,
        perspectiveOrigin: "50% 50%",
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 1920,
          height: 1080,
          transformOrigin: "50% 50%",
          transformStyle: "preserve-3d",
          transform: `translate3d(${v.x}px,${v.y}px,0) scale(${v.scale}) rotateX(${v.rotateX}deg) rotateY(${v.rotateY}deg) rotateZ(${v.rotateZ}deg)`,
        }}
      >
        {children}
      </div>
    </div>
  );
};
