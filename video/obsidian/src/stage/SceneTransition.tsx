import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, EASE_MOVE } from "../timeline";
export const SceneTransition: React.FC<{
  children: React.ReactNode;
  duration: number;
}> = ({ children, duration }) => {
  const f = useCurrentFrame();
  const opacity =
    progress(f, 0, 20, EASE_MOVE) *
    (1 - progress(f, duration - 22, 21, EASE_MOVE));
  return (
    <div style={{ position: "absolute", inset: 0, opacity }}>{children}</div>
  );
};
