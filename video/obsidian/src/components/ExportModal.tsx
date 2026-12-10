import React from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import { progress, lerp, EASE_MOVE } from "../timeline";
import { TactileCursor } from "../stage/TactileCursor";
import { AppFonts, AppIcon } from "./AppUI";
export const ScheduleGrid: React.FC<{ width?: number; height?: number }> = ({
  width = 720,
  height = 1100,
}) => (
  <Img
    src={staticFile("app/timetable-screen.png")}
    style={{
      width,
      height,
      objectFit: "cover",
      objectPosition: "top",
      borderRadius: 28,
    }}
  />
);
export const ExportModal = () => {
  const f = useCurrentFrame(),
    vertical = progress(f, 95, 38, EASE_MOVE),
    press = Math.sin(progress(f, 225, 24) * Math.PI),
    h = lerp(304, 430, vertical);
  return (
    <div
      className="app-ui app-card"
      style={{
        width: 785,
        padding: 34,
        borderRadius: 28,
        position: "relative",
        boxShadow: "0 35px 100px #000b",
      }}
    >
      <AppFonts />
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: 29, fontWeight: 700 }}>
            Export Timetable Image
          </div>
          <div className="app-muted" style={{ fontSize: 20, marginTop: 12 }}>
            {vertical > 0.5
              ? "Vertical PNG · 2760×3030px"
              : "Horizontal PNG · 3840×1644px"}
          </div>
        </div>
        <AppIcon type="x" size={29} color="#a0a0a8" />
      </div>
      <div style={{ display: "flex", gap: 20, margin: "28px 0 25px" }}>
        {["Horizontal", "Vertical"].map((x, i) => (
          <div
            key={x}
            className="app-pill"
            style={{
              height: 61,
              flex: 1,
              fontSize: 23,
              fontWeight: 700,
              background: (i === 0 ? vertical < 0.5 : vertical >= 0.5)
                ? "#8b78ff"
                : "#2b2b30",
              border: "1px solid #ffffff19",
              color: (i === 0 ? vertical < 0.5 : vertical >= 0.5)
                ? "#141418"
                : "#a0a0a8",
            }}
          >
            <AppIcon type={i ? "phone" : "horizontal"} size={25} />
            {x}
          </div>
        ))}
      </div>
      <div
        style={{
          height: h,
          borderRadius: 23,
          border: "1px solid #ffffff16",
          background: "#121215",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <Img
          src={staticFile("app/export-horizontal.png")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            opacity: 1 - vertical,
          }}
        />
        <Img
          src={staticFile("app/export-vertical.png")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            opacity: vertical,
          }}
        />
      </div>
      <div style={{ display: "flex", gap: 20, marginTop: 28 }}>
        <div
          className="app-cta"
          style={{
            flex: 1,
            background: "#323234",
            border: "1px solid #ffffff19",
          }}
        >
          <AppIcon type="share" size={27} />
          Share
        </div>
        <div
          className="app-cta"
          style={{
            flex: 1,
            color: "#111116",
            transform: `scale(${1 - press * 0.025})`,
          }}
        >
          <AppIcon type="download" size={27} />
          Save PNG
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(110deg,transparent 35%,#ffffff55 50%,transparent 65%)",
              transform: `translateX(${lerp(-115, 115, progress(f, 225, 32))}%)`,
            }}
          />
        </div>
      </div>
      <TactileCursor at={95} x={588} y={155} />
      <div style={{ position: "absolute", left: 0, top: h + 209 }}>
        <TactileCursor at={225} x={588} y={40} />
      </div>
    </div>
  );
};
