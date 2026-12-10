import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, lerp, COLORS } from "../timeline";
import { Panel, Pill, Icon } from "./UI";
import { TactileCursor } from "../stage/TactileCursor";
export const attendanceState = (f: number) => {
  const m1 = progress(f, 55, 24),
    m2 = progress(f, 115, 24),
    on = progress(f, 275, 34);
  const misses = m1 + m2,
    total = 28 + misses,
    present = 26 + 3 * on;
  return {
    misses,
    on,
    total,
    pct: (present / total) * 100,
    headroom: 6 - misses,
  };
};
export const WhatIfDrawer = () => {
  const f = useCurrentFrame(),
    s = attendanceState(f);
  return (
    <Panel width={1070} style={{ padding: 42 }} sheet>
      <div
        className="row"
        style={{ paddingBottom: 30, borderBottom: "1px solid #ffffff0c" }}
      >
        <div>
          <div className="h2">Admin 3-Class Buffer</div>
          <div className="muted small" style={{ fontSize: 17, marginTop: 9 }}>
            Optional estimate · not guaranteed eligibility
          </div>
        </div>
        <div className="row" style={{ gap: 18 }}>
          <span
            className="mono"
            style={{
              fontSize: 15,
              color: s.on > 0.5 ? COLORS.violet : "#565b66",
            }}
          >
            {s.on > 0.5 ? "ON" : "OFF · True"}
          </span>
          <div
            style={{
              position: "relative",
              width: 68,
              height: 36,
              borderRadius: 22,
              border: "1px solid #ffffff13",
              background: `rgba(139,124,246,${0.06 + s.on * 0.38})`,
              boxShadow: `0 0 ${s.on * 23}px #8b7cf61b`,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 5,
                left: 5 + 32 * s.on,
                width: 24,
                height: 24,
                borderRadius: 20,
                background: s.on > 0.5 ? "#d9d2ff" : "#8a8f9a",
                boxShadow: "0 2px 5px #0008",
              }}
            />
          </div>
        </div>
      </div>
      <div className="row" style={{ marginTop: 30, alignItems: "flex-start" }}>
        <div>
          <span className="mono" style={{ fontSize: 18, color: COLORS.violet }}>
            CHM317
          </span>
          <div style={{ fontSize: 29, fontWeight: 500, marginTop: 12 }}>
            Organic Stereochemistry & Synthesis
          </div>
          <div className="muted small" style={{ fontSize: 17, marginTop: 10 }}>
            Prof. Walter H. White
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div
            style={{
              fontSize: 52,
              fontWeight: 500,
              color: s.on > 0.1 ? COLORS.emerald : "#f4f5f7",
              letterSpacing: -3,
            }}
          >
            {s.pct.toFixed(1)}
            <span style={{ fontSize: 26 }}>%</span>
          </div>
          <div
            style={{
              fontSize: 16,
              marginTop: 8,
              color: s.on > 0.5 ? COLORS.emerald : COLORS.rose,
            }}
          >
            {s.on > 0.5
              ? "+3 buffered · Advisory"
              : s.misses > 0.2
                ? `${(s.pct - 92.857).toFixed(1)}% simulated`
                : "True attendance"}
          </div>
        </div>
      </div>
      <div className="track" style={{ margin: "29px 0", height: 6 }}>
        <div
          className="fill"
          style={{
            width: s.pct + "%",
            background: s.on > 0.5 ? "#34d399" : "#8b7cf6",
          }}
        />
      </div>
      <div className="row" style={{ padding: "4px 15px 25px" }}>
        {[
          ["Total", Math.round(s.total)],
          ["Present", s.on > 0.5 ? 29 : 26],
          ["Absent", s.on > 0.5 ? 1 : Math.round(2 + s.misses)],
          ["Can Miss", `${Math.round(s.on > 0.5 ? 8 : s.headroom)} classes`],
        ].map(([title, value], i) => (
          <div key={title} style={{ textAlign: i === 3 ? "right" : "left" }}>
            <div className="muted" style={{ fontSize: 16, marginBottom: 10 }}>
              {title}
            </div>
            <div
              style={{
                fontSize: i === 3 ? 29 : 32,
                fontWeight: 500,
                color:
                  i === 1 ? COLORS.emerald : i === 2 ? COLORS.rose : undefined,
              }}
            >
              {value}
            </div>
          </div>
        ))}
      </div>
      <div className="line" style={{ margin: "0 0 24px" }} />
      <div className="row" style={{ marginBottom: 22 }}>
        <div className="row" style={{ gap: 13 }}>
          <div
            style={{
              width: 7,
              height: 18,
              background: "#8b7cf6",
              borderRadius: 5,
            }}
          />
          <span className="h2">What-If</span>
          <Pill>{s.on > 0.5 ? "Admin (+3 Buffer)" : "True"}</Pill>
        </div>
        <span className="pill muted">↺ Reset</span>
      </div>
      <div className="row" style={{ gap: 20 }}>
        {[false, true].map((miss) => (
          <div
            key={String(miss)}
            style={{
              position: "relative",
              flex: 1,
              background: "#090a0d",
              border: "1px solid #ffffff0a",
              borderRadius: 21,
              padding: "22px 26px",
            }}
          >
            <div
              style={{
                fontSize: 19,
                color: miss ? "#c17d8b" : "#7ab49f",
                marginBottom: 22,
              }}
            >
              {miss ? "Miss Next" : "Attend Next"}
            </div>
            <div className="row">
              <span className="pill" style={{ padding: 8 }}>
                <Icon type="minus" size={17} />
              </span>
              <span
                style={{
                  fontSize: 32,
                  fontWeight: 500,
                  color: miss && s.misses > 0.1 ? COLORS.rose : undefined,
                }}
              >
                {miss ? Math.round(s.misses) : 0}
              </span>
              <span
                className="pill"
                style={{
                  padding: 8,
                  borderColor: miss ? "#f43f5e35" : "#34d39925",
                  color: miss ? COLORS.rose : COLORS.emerald,
                }}
              >
                <Icon type="plus" size={17} />
              </span>
            </div>
            {miss && (
              <>
                <TactileCursor at={55} x={395} y={100} />
                <TactileCursor at={115} x={395} y={100} />
              </>
            )}
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 25 }}>
        <span className="meta">75% threshold · local projection</span>
        <span
          className="small"
          style={{ fontSize: 17, color: COLORS.emerald, opacity: s.on }}
        >
          CHM323 · 100.0% · +2 buffered
        </span>
      </div>
      <TactileCursor at={275} x={988} y={63} />
    </Panel>
  );
};
