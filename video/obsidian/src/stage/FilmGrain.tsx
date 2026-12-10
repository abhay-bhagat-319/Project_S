import React from "react";
import { staticFile, useCurrentFrame } from "remotion";
// A seeded monochrome tile replaces a full-frame feTurbulence evaluation.
// Same perceptual texture, deterministic offsets, far less software-compositor work.
export const FilmGrain = () => {
  const f = useCurrentFrame(),
    step = Math.floor(f / 3);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: 0.03,
        mixBlendMode: "overlay",
        pointerEvents: "none",
        backgroundImage: `url(${staticFile("grain.png")})`,
        backgroundRepeat: "repeat",
        backgroundPosition: `${(step * 37) % 256}px ${(step * 71) % 256}px`,
      }}
    />
  );
};
