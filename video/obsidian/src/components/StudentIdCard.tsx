import React from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import { progress, lerp, EASE_MOVE } from "../timeline";
export const StudentIdCard = () => {
  const f = useCurrentFrame(),
    p = progress(f, 10, 140, EASE_MOVE),
    angle = lerp(-38, 188, p);
  const face: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    borderRadius: 25,
    backfaceVisibility: "hidden",
    WebkitBackfaceVisibility: "hidden",
    overflow: "hidden",
    background: "#d4d8e0",
    border: "1px solid #d4d8e040",
    boxShadow: "0 28px 90px #000b",
  };
  return (
    <div
      style={{
        width: 880,
        height: 556,
        transformStyle: "preserve-3d",
        transform: `rotateY(${angle}deg)`,
        position: "relative",
      }}
    >
      {["front", "back"].map((side, i) => (
        <div
          key={side}
          style={{ ...face, transform: i ? "rotateY(180deg)" : undefined }}
        >
          <Img
            src={staticFile(`app/id-${side}.png`)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "fill",
              filter: "brightness(.84) saturate(.92)",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(135deg,transparent,#00000020)",
              pointerEvents: "none",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: -250,
              background:
                "linear-gradient(115deg,transparent 40%,#d4d8e04a 49%,#d4d8e078 50%,transparent 59%)",
              transform: `translateX(${lerp(-900, 900, p)}px)`,
              mixBlendMode: "soft-light",
            }}
          />
        </div>
      ))}
    </div>
  );
};
