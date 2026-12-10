import React from "react";
import { useCurrentFrame } from "remotion";
import { progress } from "../timeline";
import {
  Screen,
  Avatar,
  AppPill,
  AppIcon,
  AppDock,
  ProgressBar,
  StatTray,
  courses,
} from "./AppUI";
export const ProfilePanel = () => {
  const f = useCurrentFrame(),
    p = progress(f, 0, 110);
  return (
    <Screen title="Profile">
      <div className="app-content">
        <div
          className="app-card"
          style={{
            height: 186,
            display: "flex",
            alignItems: "center",
            gap: 22,
          }}
        >
          <Avatar />
          <div>
            <div
              style={{ fontSize: 26, fontWeight: 700, whiteSpace: "nowrap" }}
            >
              Pinkman Jesse Bruce
            </div>
            <div className="app-muted" style={{ fontSize: 17, marginTop: 10 }}>
              Roll Number: 24148
            </div>
            <div className="app-muted" style={{ fontSize: 17, marginTop: 8 }}>
              Chemistry
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <AppPill
                active
                style={{ fontSize: 16, padding: "6px 15px", fontWeight: 700 }}
              >
                CPI: 9.91
              </AppPill>
              <AppPill
                style={{
                  fontSize: 16,
                  padding: "6px 13px",
                  color: "#e2dcff",
                  background: "#8b78ff22",
                  borderColor: "#8b78ff66",
                }}
              >
                <AppIcon type="phone" size={17} />
                ID Card
              </AppPill>
            </div>
          </div>
        </div>
        <div className="app-section">Quick Access</div>
        <div style={{ display: "flex", gap: 10 }}>
          {[
            ["calendar", "DOAA\nSchedule", "#8b78ff"],
            ["table", "Timetable", "#e2dcff"],
            ["doc", "Reports", "#f99fc6"],
            ["doc", "Attendance", "#60cc77"],
          ].map(([icon, label, c]) => (
            <div
              key={label}
              className="app-card"
              style={{
                padding: 13,
                flex: 1,
                borderRadius: 28,
                height: 104,
                display: "flex",
                alignItems: "center",
                flexDirection: "column",
                justifyContent: "center",
                gap: 9,
              }}
            >
              <AppIcon type={icon} size={30} color={c} />
              <span
                style={{
                  fontSize: 16,
                  fontWeight: 500,
                  whiteSpace: "pre-line",
                  textAlign: "center",
                  lineHeight: 1.3,
                }}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
        <div className="app-section">Academic Progress</div>
        <div style={{ display: "flex", gap: 18 }}>
          {[
            {
              n: 14,
              t: "Passed Courses",
              a: "#04b581",
              b: "#009b70",
              ok: true,
            },
            {
              n: 0,
              t: "Failed Courses",
              a: "#f42c65",
              b: "#e91443",
              ok: false,
            },
          ].map((x) => (
            <div
              key={x.t}
              style={{
                flex: 1,
                position: "relative",
                height: 104,
                borderRadius: 28,
                background: `linear-gradient(115deg,${x.a},${x.b})`,
                padding: "19px 20px",
              }}
            >
              <div style={{ fontSize: 34, fontWeight: 700 }}>{x.n}</div>
              <div style={{ fontSize: 17, fontWeight: 500, marginTop: 8 }}>
                {x.t}
              </div>
              <span
                style={{
                  position: "absolute",
                  right: 18,
                  top: 21,
                  borderRadius: "50%",
                  background: "#ffffff44",
                  padding: 7,
                  display: "flex",
                }}
              >
                <span
                  style={{
                    background: "#fff",
                    color: x.b,
                    borderRadius: "50%",
                    display: "flex",
                    padding: 3,
                  }}
                >
                  <AppIcon type={x.ok ? "check" : "x"} size={14} />
                </span>
              </span>
            </div>
          ))}
        </div>
        <div className="app-section">Academic Performance Trend</div>
        <div className="app-card" style={{ padding: "25px 12px", height: 310 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 22,
              fontSize: 15,
              color: "#a0a0a8",
              marginBottom: 28,
            }}
          >
            <span>
              <i
                style={{
                  display: "inline-block",
                  width: 12,
                  height: 12,
                  borderRadius: 20,
                  background: "#8b78ff",
                  marginRight: 8,
                }}
              />
              CPI (Cumulative)
            </span>
            <span>
              <i
                style={{
                  display: "inline-block",
                  width: 12,
                  height: 12,
                  borderRadius: 20,
                  background: "#f99fc6",
                  marginRight: 8,
                }}
              />
              SPI (Semester)
            </span>
          </div>
          <svg viewBox="0 0 460 230" width="100%" height="230">
            <defs>
              <linearGradient id="cpi-shade" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#8b78ff" stopOpacity=".2" />
                <stop offset="1" stopColor="#8b78ff" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[35, 85, 135, 185].map((y, i) => (
              <g key={y}>
                <text
                  x="0"
                  y={y + 4}
                  fill="#a0a0a8"
                  fontFamily="Roboto"
                  fontSize="13"
                >
                  {["10.0", "8.0", "6.0", "4.0"][i]}
                </text>
                <line
                  x1="35"
                  x2="455"
                  y1={y}
                  y2={y}
                  stroke="#ffffff14"
                  strokeDasharray="4 5"
                />
              </g>
            ))}
            <path
              d="M38 74 178 63 318 57 455 37V230H38Z"
              fill="url(#cpi-shade)"
              opacity={p}
            />
            <path
              d="M38 74 178 56 318 42 455 37"
              stroke="#f99fc6"
              strokeWidth="3"
              strokeDasharray="2 3"
              fill="none"
              opacity={p}
            />
            <path
              d="M38 74 178 63 318 57 455 37"
              fill="none"
              stroke="#8b78ff"
              strokeWidth="5"
              pathLength="1"
              strokeDasharray="1"
              strokeDashoffset={1 - p}
            />
            {[38, 178, 318, 455].map((x, i) => (
              <g key={x} opacity={p}>
                <circle cx={x} cy={[74, 56, 42, 37][i]} r="5" fill="#f99fc6" />
                <circle cx={x} cy={[74, 63, 57, 37][i]} r="6" fill="#8b78ff" />
              </g>
            ))}
          </svg>
        </div>
      </div>
    </Screen>
  );
};
export const BufferBar: React.FC<{ on?: number }> = ({ on = 0 }) => (
  <div
    className="app-card"
    style={{
      borderRadius: 28,
      padding: "16px 19px",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      width: "100%",
    }}
  >
    <div>
      <div style={{ fontSize: 19, fontWeight: 700, display: "flex", gap: 11 }}>
        Admin 3-Class Buffer{" "}
        <span
          style={{
            fontSize: 14,
            color: on > 0.5 ? "#8b78ff" : "#a0a0a8",
            alignSelf: "center",
          }}
        >
          {on > 0.5 ? "ON" : "OFF · True"}
        </span>
      </div>
      <div style={{ fontSize: 15, color: "#a0a0a8", marginTop: 6 }}>
        {on > 0.5 ? "3 absents counted as present" : "Switch for admin (+3)"}
      </div>
    </div>
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 23,
        color: "#e2dcff",
      }}
    >
      <AppIcon type="info" size={23} />
      <div
        style={{
          width: 51,
          height: 27,
          borderRadius: 30,
          background: on > 0.5 ? "#8b78ff" : "#59595c",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 31,
            height: 31,
            borderRadius: 30,
            left: lerpNum(-2, 24, on),
            top: -2,
            background: "#f4f5f7",
            boxShadow: "0 1px 4px #0006",
          }}
        />
      </div>
    </div>
  </div>
);
const lerpNum = (a: number, b: number, p: number) => a + (b - a) * p;
export const MiniAttendance: React.FC<{ index: number }> = ({ index }) => {
  const d = courses[index],
    pct = (d.present / d.total) * 100;
  return (
    <div className="app-card" style={{ padding: 22, marginTop: 20 }}>
      <div
        style={{ display: "flex", justifyContent: "space-between", gap: 12 }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, color: "#a0a0a8", whiteSpace: "nowrap" }}>
            <b style={{ color: "#8b78ff", fontSize: 17 }}>{d.code}</b> ·{" "}
            {d.faculty}
          </div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
              overflow: "hidden",
              margin: "9px 0 15px",
            }}
          >
            {d.title}
          </div>
        </div>
        <span className="app-percentage" style={{ fontSize: 21, height: 42 }}>
          {pct.toFixed(1)}%
        </span>
      </div>
      <ProgressBar value={pct} />
      <div style={{ marginTop: 23 }}>
        <StatTray
          total={d.total}
          present={d.present}
          absent={d.total - d.present}
          canMiss={Math.max(0, Math.floor((4 * d.present - 3 * d.total) / 3))}
        />
      </div>
      <div className="app-line" />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: 16, color: "#8b78ff", fontWeight: 500 }}>
          View {d.total} class logs & history ›
        </span>
        <AppPill
          style={{ fontSize: 14, padding: "8px 12px", color: "#a0a0a8" }}
        >
          <AppIcon type="table" size={16} />
          What-If
        </AppPill>
      </div>
    </div>
  );
};
export const AttendancePanel = () => (
  <Screen title="Attendance" active={1}>
    <div className="app-content" style={{ paddingTop: 12 }}>
      <div
        className="app-muted"
        style={{
          display: "flex",
          justifyContent: "center",
          fontSize: 14,
          gap: 7,
          marginBottom: 17,
        }}
      >
        <AppIcon type="reset" size={16} />
        Cached from 3:53 PM 12/10/2026
      </div>
      <BufferBar />
      {[0, 1, 2].map((i) => (
        <MiniAttendance index={i} key={i} />
      ))}
    </div>
  </Screen>
);
export const TimetablePanel = () => (
  <Screen
    header={
      <div
        style={{
          height: 78,
          position: "relative",
          textAlign: "center",
          paddingTop: 15,
        }}
      >
        <span
          style={{
            position: "absolute",
            left: 22,
            top: 16,
            width: 40,
            height: 40,
            background: "#171719",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AppIcon type="chevron" size={22} />
        </span>
        <div style={{ fontSize: 25, fontWeight: 700 }}>Timetable</div>
        <div className="app-muted" style={{ fontSize: 16, marginTop: 7 }}>
          2026-2027-1 Semester
        </div>
      </div>
    }
  >
    <div className="app-content" style={{ paddingTop: 8 }}>
      <div className="app-buttons">
        {[
          ["reset", "Reset"],
          ["edit", "Edit"],
          ["share", "Export"],
        ].map(([i, t]) => (
          <AppPill
            key={t}
            style={{ flex: 1, fontSize: 16, padding: 11, color: "#a0a0a8" }}
          >
            <AppIcon type={i} size={18} />
            {t}
          </AppPill>
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, margin: "23px 0" }}>
        {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
          <div
            key={d}
            style={{
              flex: 1,
              borderRadius: 22,
              height: 67,
              background: d === "Thu" ? "#8b78ff" : "#1b1b1e",
              border: "1px solid #ffffff0e",
              color: d === "Thu" ? "#141418" : "#a0a0a8",
              display: "flex",
              flexDirection: "column",
              gap: 7,
              alignItems: "center",
              justifyContent: "center",
              fontWeight: d === "Thu" ? 700 : 400,
            }}
          >
            {d}
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: d === "Thu" ? "#141418" : "#555",
              }}
            />
          </div>
        ))}
      </div>
      <div
        className="row"
        style={{ fontSize: 18, fontWeight: 700, marginBottom: 25 }}
      >
        <span>Thursday · Today</span>
        <span className="app-muted" style={{ fontSize: 14, fontWeight: 400 }}>
          2 classes
        </span>
      </div>
      {[
        {
          code: "BIO335",
          title: "Polymer Containment",
          safe: "81% · +2 safe",
          place: "AB1-148",
          time: "10:00 – 11:00 AM",
          hour: "10:00 AM",
          end: "11:00 AM",
        },
        {
          code: "HSS302",
          title: "Corporate Structuring",
          safe: "89% · +5 safe",
          place: "CC-A1A",
          time: "11:00 AM – 12:00 PM",
          hour: "11:00 AM",
          end: "12:00 PM",
        },
      ].map((x) => (
        <div
          key={x.code}
          style={{
            display: "flex",
            gap: 13,
            position: "relative",
            marginBottom: 18,
          }}
        >
          <div
            style={{
              width: 100,
              paddingTop: 17,
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            {x.hour}
            <div
              className="app-muted"
              style={{ fontSize: 13, fontWeight: 400, marginTop: 6 }}
            >
              {x.end}
            </div>
          </div>
          <div
            style={{
              width: 22,
              position: "relative",
              paddingTop: 19,
              color: "#bd8095",
            }}
          >
            <span
              style={{
                position: "absolute",
                top: 33,
                bottom: -32,
                left: 10,
                width: 1,
                background: "#805266",
              }}
            />
            <span
              style={{
                display: "flex",
                width: 22,
                height: 22,
                borderRadius: "50%",
                border: "1px solid #bd8095",
                position: "relative",
                background: "#0f0f0f",
              }}
            >
              <AppIcon type="check" size={19} />
            </span>
          </div>
          <div
            className="app-card"
            style={{
              flex: 1,
              padding: 19,
              borderRadius: 22,
              borderLeft: "5px solid #985d75",
            }}
          >
            <div className="row" style={{ gap: 8 }}>
              <span
                style={{
                  background: "#38232e",
                  borderRadius: 7,
                  color: "#d7a3b5",
                  padding: "4px 10px",
                  fontSize: 15,
                  fontWeight: 700,
                }}
              >
                {x.code}
              </span>
              <AppPill
                style={{
                  padding: "3px 9px",
                  fontSize: 13,
                  color: "#60cc77",
                  background: "#60cc7712",
                  borderColor: "#60cc7725",
                }}
              >
                {x.safe}
              </AppPill>
            </div>
            <div
              style={{ fontSize: 19, fontWeight: 700, margin: "14px 0 12px" }}
            >
              {x.title}
            </div>
            <div className="app-muted" style={{ fontSize: 12 }}>
              {x.place}　◷ {x.time}
            </div>
          </div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 16, marginTop: 28 }}>
        <span style={{ fontSize: 16, width: 100, fontWeight: 700 }}>
          1:00 PM
          <div
            className="app-muted"
            style={{ fontSize: 12, marginTop: 6, fontWeight: 400 }}
          >
            2:00 PM
          </div>
        </span>
        <div
          style={{
            flex: 1,
            padding: 13,
            borderRadius: 16,
            background: "#332710",
            border: "1px solid #7e641d77",
            fontSize: 15,
            color: "#e9c75b",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>⚒ Lunch Break</span>
          <span style={{ fontSize: 12 }}>1:00 – 2:00 PM</span>
        </div>
      </div>
    </div>
  </Screen>
);
