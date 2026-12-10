import React from "react";
import { useCurrentFrame } from "remotion";
import { progress } from "../timeline";
export const TactileCursor: React.FC<{ at: number; x: number; y: number }> = ({
  at,
  x,
  y,
}) => {
  const f = useCurrentFrame(),
    p = progress(f, at, 34);
  if (f < at || f > at + 34) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x - 24,
        top: y - 24,
        width: 48,
        height: 48,
        borderRadius: "50%",
        border: "1px solid #b0a6ff",
        background:
          "radial-gradient(circle,rgba(139,124,246,.23),transparent 70%)",
        opacity: (1 - p) * 0.7,
        transform: `scale(${0.5 + p * 1.7})`,
        boxShadow: "0 0 24px #8b7cf62b",
        pointerEvents: "none",
      }}
    />
  );
};
