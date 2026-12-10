import React from "react";
import { Composition, AbsoluteFill } from "remotion";
import { Film } from "./Film";
import { FPS, TOTAL_FRAMES, WIDTH, HEIGHT, RESOLUTION_SCALE } from "./timeline";
const ScaledFilm = () => (
  <AbsoluteFill>
    <div
      style={{
        position: "relative",
        width: 1920,
        height: 1080,
        transform: `scale(${RESOLUTION_SCALE})`,
        transformOrigin: "0 0",
      }}
    >
      <Film />
    </div>
  </AbsoluteFill>
);
export const Root = () => (
  <Composition
    id="ProjectSObsidian"
    component={ScaledFilm}
    durationInFrames={TOTAL_FRAMES}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
  />
);
