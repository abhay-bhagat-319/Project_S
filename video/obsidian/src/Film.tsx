import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, staticFile } from "remotion";
import { shots, progress } from "./timeline";
import { SceneTransition } from "./stage/SceneTransition";
import { StudioVignette } from "./stage/StudioVignette";
import { FilmGrain } from "./stage/FilmGrain";
import {
  LogoWake,
  AuthScene,
  CascadeScene,
  WhatIfScene,
  MarksScene,
  ExportScene,
  IdentityScene,
  ArchitectureScene,
  LockupScene,
} from "./scenes/Scenes";
import "./styles.css";
const scenes = [
  LogoWake,
  AuthScene,
  CascadeScene,
  WhatIfScene,
  MarksScene,
  ExportScene,
  IdentityScene,
  ArchitectureScene,
  LockupScene,
];
export const Film = () => {
  const globalFrame = useCurrentFrame();
  const ambientFade = 1 - progress(globalFrame, 3144, 35);
  return (
    <AbsoluteFill
      className="film"
      style={{ background: "#000", overflow: "hidden" }}
    >
      <style>
        {[400, 500, 600, 700]
          .map(
            (w) =>
              `@font-face{font-family:Inter;font-weight:${w};src:url('${staticFile(`fonts/inter-latin-${w}-normal.woff2`)}') format('woff2');font-display:block}`,
          )
          .join("") +
          `@font-face{font-family:'JetBrains Mono';src:url('${staticFile("fonts/jetbrains-mono-latin-400-normal.woff2")}') format('woff2');font-display:block}`}
      </style>
      <AbsoluteFill
        style={{
          opacity: ambientFade,
          background:
            "radial-gradient(ellipse at 52% 46%,rgba(124,106,247,.08) 0%,rgba(16,17,22,.45) 42%,#000 78%)",
        }}
      />
      {shots.map((s, i) => {
        const Scene = scenes[i];
        return (
          <Sequence
            key={s.id}
            from={s.start}
            durationInFrames={s.duration}
            name={s.id}
          >
            <SceneTransition duration={s.duration}>
              <Scene />
            </SceneTransition>
          </Sequence>
        );
      })}
      <StudioVignette />
      <FilmGrain />
    </AbsoluteFill>
  );
};
