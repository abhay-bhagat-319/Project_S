import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, lerp, EASE_MOVE, COLORS } from "../timeline";
import { Panel, Header, Button, Icon } from "./UI";
import { TactileCursor } from "../stage/TactileCursor";
export const ScheduleGrid: React.FC<{ width?: number; height?: number }> = ({
  width = 720,
  height = 420,
}) => (
  <svg
    width={width}
    height={height}
    viewBox="0 0 720 420"
    preserveAspectRatio="none"
  >
    <rect width="720" height="420" rx="14" fill="#0b0c10" />
    {[0, 1, 2, 3, 4].map((i) => (
      <g key={i}>
        <text
          x={74 + i * 132}
          y="27"
          fill="#8a8f9a"
          fontSize="12"
          fontFamily="Inter"
        >
          {["MON", "TUE", "WED", "THU", "FRI"][i]}
        </text>
        <line
          x1={55 + i * 132}
          x2={55 + i * 132}
          y1="42"
          y2="405"
          stroke="#ffffff0c"
        />
      </g>
    ))}
    {[0, 1, 2, 3, 4].map((i) => (
      <g key={i}>
        <text x="8" y={75 + i * 72} fill="#565b66" fontSize="11">
          {9 + i}:00
        </text>
        <line
          x1="50"
          x2="705"
          y1={45 + i * 72}
          y2={45 + i * 72}
          stroke="#ffffff09"
        />
      </g>
    ))}
    {Array.from({ length: 15 }, (_, i) => {
      const x = 61 + (i % 5) * 132,
        y = 50 + Math.floor(i / 5) * 112 + (i % 3) * 9;
      return (
        <g key={i}>
          <rect
            x={x}
            y={y}
            width="118"
            height={i % 3 === 1 ? 87 : 65}
            rx="7"
            fill={i % 3 === 0 ? "#8b7cf60c" : "#ffffff03"}
            stroke="#ffffff14"
          />
          <rect
            x={x}
            y={y + 7}
            width="2"
            height="47"
            rx="1"
            fill={i % 3 === 0 ? "#8b7cf6" : "#565b66"}
          />
          <text
            x={x + 10}
            y={y + 22}
            fontFamily="Inter"
            fontSize="10"
            fill="#b8bbc3"
          >
            {
              ["Applied Magnetics", "Organic Chemistry", "Compliance Lab"][
                i % 3
              ]
            }
          </text>
          <text
            x={x + 10}
            y={y + 41}
            fontFamily="Inter"
            fontSize="9"
            fill="#565b66"
          >
            LHC–305 · Slot {String.fromCharCode(65 + (i % 5))}
          </text>
        </g>
      );
    })}
  </svg>
);
export const ExportModal = () => {
  const f = useCurrentFrame(),
    p = progress(f, 95, 42, EASE_MOVE),
    saved = progress(f, 225, 26),
    width = lerp(620, 270, p),
    height = lerp(275, 350, p);
  return (
    <Panel width={785} sheet style={{ padding: 38 }}>
      <Header
        title="Export Timetable Image"
        sub="High-resolution PNG"
        right={<span className="meta">×</span>}
      />
      <div
        style={{
          display: "flex",
          position: "relative",
          height: 57,
          padding: 5,
          border: "1px solid #ffffff12",
          borderRadius: 18,
          background: "#08090c",
          marginBottom: 26,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 5 + p * 348,
            top: 5,
            width: 348,
            height: 45,
            borderRadius: 13,
            background: "#8b7cf61c",
            border: "1px solid #8b7cf640",
          }}
        />
        {["Horizontal", "Vertical"].map((x, i) => (
          <div
            key={x}
            style={{
              position: "relative",
              flex: 1,
              textAlign: "center",
              paddingTop: 10,
              fontSize: 19,
              color: (i === 0 ? p < 0.5 : p > 0.5) ? "#c2b9ff" : "#8a8f9a",
            }}
          >
            {x}
          </div>
        ))}
      </div>
      <div
        style={{
          height: 385,
          border: "1px solid #ffffff10",
          borderRadius: 18,
          background: "#08090a",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <div style={{ width, height, boxShadow: "0 10px 35px #0008" }}>
          <ScheduleGrid width={width} height={height} />
        </div>
      </div>
      <div className="row" style={{ marginTop: 28, gap: 15 }}>
        <div style={{ flex: 1 }}>
          <Button
            style={{
              background: "#ffffff03",
              borderColor: "#ffffff13",
              color: "#8a8f9a",
            }}
          >
            Share
          </Button>
        </div>
        <div style={{ flex: 1 }}>
          <Button
            style={{
              borderColor: saved > 0.5 ? "#34d39950" : undefined,
              color: saved > 0.5 ? COLORS.emerald : undefined,
            }}
          >
            <Icon type={saved > 0.5 ? "check" : "download"} size={20} />
            {saved > 0.5 ? "Saved to device" : "Save PNG"}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(110deg,transparent 35%,#ffffff16 50%,transparent 65%)",
                transform: `translateX(${lerp(-110, 110, progress(f, 225, 35))}%)`,
              }}
            />
          </Button>
        </div>
      </div>
      <TactileCursor at={95} x={558} y={154} />
      <TactileCursor at={225} x={569} y={670} />
    </Panel>
  );
};
