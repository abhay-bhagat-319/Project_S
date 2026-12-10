import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, COLORS, lerp } from "../timeline";
import { Panel, Header, Logo, Pill, Icon, data } from "./UI";
export const ProfilePanel = () => {
  const f = useCurrentFrame(),
    p = progress(f, 25, 110);
  return (
    <Panel width={525}>
      <Header title="Profile" right={<span className="meta">2026–27</span>} />
      <div
        className="card row"
        style={{ justifyContent: "flex-start", gap: 22 }}
      >
        <div
          className="icon-box"
          style={{ width: 74, height: 74, borderRadius: 22 }}
        >
          <Logo size={55} />
        </div>
        <div>
          <div style={{ fontSize: 23, fontWeight: 600 }}>
            Pinkman Jesse Bruce
          </div>
          <div className="muted" style={{ fontSize: 16, marginTop: 7 }}>
            Roll Number · 24148
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <Pill>Chemistry</Pill>
            <Pill>BS–MS</Pill>
          </div>
        </div>
      </div>
      <div className="h2" style={{ marginTop: 30, marginBottom: 18 }}>
        Academic progress
      </div>
      <div className="row" style={{ gap: 14 }}>
        {[
          { v: "14", t: "Passed courses", c: "#34d399" },
          { v: "0", t: "Failed courses", c: "#f43f5e" },
        ].map((x) => (
          <div
            key={x.t}
            className="card"
            style={{
              flex: 1,
              borderColor: x.c + "35",
              background: `radial-gradient(ellipse at 0 0,${x.c}14,transparent 80%),#101217`,
            }}
          >
            <div style={{ fontSize: 38, fontWeight: 500 }}>{x.v}</div>
            <div className="muted" style={{ fontSize: 15, marginTop: 5 }}>
              {x.t}
            </div>
          </div>
        ))}
      </div>
      <div className="h2" style={{ marginTop: 30 }}>
        Academic performance
      </div>
      <div
        className="muted small"
        style={{ fontSize: 15, margin: "10px 0 14px" }}
      >
        CPI / SPI trajectory
      </div>
      <svg viewBox="0 0 455 170" style={{ width: "100%", height: 170 }}>
        {[30, 75, 120, 160].map((y) => (
          <line key={y} x1="0" x2="455" y1={y} y2={y} stroke="#ffffff0a" />
        ))}
        <path
          d="M15 130 120 109 230 84 340 62 440 30"
          fill="none"
          stroke="#8b7cf6"
          strokeWidth="3"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - p}
        />
        <path
          d="M15 145 120 117 230 101 340 72 440 52"
          fill="none"
          stroke="#8a8f9a"
          strokeOpacity=".5"
          strokeWidth="2"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - p}
        />
        {[15, 120, 230, 340, 440].map((x, i) => (
          <circle
            key={x}
            cx={x}
            cy={[130, 109, 84, 62, 30][i]}
            r="4"
            fill="#8b7cf6"
            opacity={p}
          />
        ))}
      </svg>
      <div className="row meta">
        <span>Semester 1</span>
        <span>Semester 5</span>
      </div>
    </Panel>
  );
};
export const AttendancePanel: React.FC<{ buffer?: number }> = ({
  buffer = 0,
}) => (
  <Panel width={535}>
    <Header title="Attendance" sub="Your classes, in perspective" />
    <div className="row card" style={{ padding: 15, marginBottom: 20 }}>
      <span className="muted small" style={{ fontSize: 16 }}>
        Admin 3-Class Buffer
      </span>
      <span className="meta">OFF · True</span>
    </div>
    {data.map((d, i) => (
      <div className="card" key={d.code} style={{ marginBottom: 16 }}>
        <div className="row">
          <span className="mono" style={{ fontSize: 16, color: COLORS.violet }}>
            {d.code}
          </span>
          <Pill color={COLORS.emerald}>
            {buffer ? "100.0" : d.pct.toFixed(1)}%
          </Pill>
        </div>
        <div
          style={{
            fontSize: 21,
            fontWeight: 500,
            lineHeight: 1.35,
            margin: "14px 0 8px",
          }}
        >
          {d.title}
        </div>
        <div className="muted" style={{ fontSize: 14 }}>
          {d.faculty}
        </div>
        <div className="track" style={{ marginTop: 22 }}>
          <div className="fill" style={{ width: d.pct + "%" }} />
        </div>
        <div className="row meta" style={{ marginTop: 18 }}>
          <span>{[26, 24, 24][i]} present</span>
          <span>6 classes to spare</span>
        </div>
      </div>
    ))}
  </Panel>
);
export const TimetablePanel = () => (
  <Panel width={535}>
    <Header title="Timetable" sub="2026–27 · Semester 1" />
    <div className="row" style={{ marginBottom: 30, gap: 8 }}>
      {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
        <div
          key={d}
          className="pill"
          style={{
            padding: "14px 16px",
            background: d === "Tue" ? "#8b7cf61c" : undefined,
            color: d === "Tue" ? "#c4bbff" : "#8a8f9a",
            borderColor: d === "Tue" ? "#8b7cf64d" : undefined,
          }}
        >
          {d}
        </div>
      ))}
    </div>
    <div className="meta" style={{ letterSpacing: 2, marginBottom: 22 }}>
      TUESDAY
    </div>
    {[
      ["9:00", "Applied Magnetics", "LHC–305 · 9:00–10:00 AM"],
      ["10:00", "Corporate Structuring", "CC–A1A · 10:00–11:00 AM"],
      ["11:00", "Forensic Compliance Lab", "AB1–148 · 11:00–1:00 PM"],
    ].map((x, i) => (
      <div
        className="row"
        key={x[1]}
        style={{ alignItems: "flex-start", marginBottom: 20, gap: 17 }}
      >
        <span className="meta" style={{ width: 44, paddingTop: 21 }}>
          {x[0]}
        </span>
        <div
          className="card"
          style={{ flex: 1, borderLeft: "2px solid #8b7cf67a", padding: 22 }}
        >
          <div
            className="mono"
            style={{ color: COLORS.violet, fontSize: 13, marginBottom: 14 }}
          >
            {["PHY211", "HSS302", "BIO315"][i]}
          </div>
          <div style={{ fontSize: 23, fontWeight: 500, marginBottom: 16 }}>
            {x[1]}
          </div>
          <div
            className="muted"
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon size={15} type="clock" />
            {x[2]}
          </div>
        </div>
      </div>
    ))}
  </Panel>
);
