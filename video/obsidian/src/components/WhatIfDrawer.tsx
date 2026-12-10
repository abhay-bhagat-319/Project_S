import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, lerp } from "../timeline";
import { AppFonts, AppPill, AppIcon, ProgressBar, StatTray } from "./AppUI";
import { BufferBar } from "./Panels";
import { TactileCursor } from "../stage/TactileCursor";
// Preserve all three original audio-click frames: buffer first, then two misses.
export const attendanceState = (f: number) => {
  const on = progress(f, 55, 28),
    m1 = progress(f, 115, 24),
    m2 = progress(f, 275, 24),
    misses = m1 + m2,
    total = 23 + misses,
    present = 16 + 3 * on;
  return {
    misses,
    on,
    total,
    present,
    pct: (present / total) * 100,
    headroom: Math.max(
      0,
      Math.floor(
        (4 * 16 + 4 * 3 * (on > 0.5 ? 1 : 0) - 3 * (23 + Math.round(misses))) /
          3,
      ),
    ),
  };
};
export const WhatIfDrawer = () => {
  const f = useCurrentFrame(),
    s = attendanceState(f),
    misses = Math.round(s.misses),
    canMiss = s.on > 0.5 ? 2 - misses : 0;
  return (
    <div className="app-ui" style={{ width: 720, position: "relative" }}>
      <AppFonts />
      <div style={{ position: "relative", marginBottom: 24 }}>
        <BufferBar on={s.on} />
        <TactileCursor at={55} x={665} y={43} />
      </div>
      <div
        className="app-card"
        style={{
          padding: 32,
          borderRadius: 40,
          border: s.on > 0.1 ? "2px solid #8b78ff88" : "2px solid #ffffff13",
          boxShadow: "0 25px 85px #0007",
        }}
      >
        <div className="row" style={{ alignItems: "center", gap: 18 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 19, color: "#a0a0a8" }}>
              <span style={{ fontSize: 24, color: "#8b78ff", fontWeight: 700 }}>
                PHY312
              </span>{" "}
              · Dr. Michael Ehrmantraut
            </div>
            <div style={{ fontSize: 27, fontWeight: 700, marginTop: 13 }}>
              Applied Magnetics & Scrapyards
            </div>
          </div>
          <span
            className="app-percentage"
            style={{ color: s.pct < 75 ? "#ff5e5e" : "#60cc77", fontSize: 29 }}
          >
            {s.pct.toFixed(1)}%
          </span>
        </div>
        <div className="row" style={{ marginTop: 26, fontSize: 18 }}>
          <span className="app-muted">True 69.6% (16P/7A)</span>
          <span style={{ fontSize: 18, color: "#60cc77", fontWeight: 700 }}>
            {s.on > 0.5
              ? "+3 buffered · Allowed"
              : s.misses > 0.1
                ? "Simulated"
                : "Below 75%"}
          </span>
        </div>
        <div style={{ marginTop: 15 }}>
          <ProgressBar value={s.pct} />
        </div>
        <div style={{ marginTop: 30 }}>
          <StatTray
            total={Math.round(s.total)}
            present={Math.round(s.present)}
            absent={Math.round(s.total - s.present)}
            canMiss={canMiss}
          />
        </div>
        <div className="app-line" style={{ margin: "28px 0" }} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 24,
          }}
        >
          <AppIcon type="table" size={26} color="#8b78ff" />
          <span style={{ fontSize: 27, fontWeight: 700, color: "#e2dcff" }}>
            What-If
          </span>
          <AppPill
            style={{
              fontSize: 17,
              fontWeight: 700,
              padding: "5px 13px",
              color: "#e2dcff",
              background: "#8b78ff26",
              borderColor: "#8b78ff80",
            }}
          >
            {s.on > 0.5 ? "Admin (+3 Buffer)" : "True"}
          </AppPill>
        </div>
        <div style={{ display: "flex", gap: 20 }}>
          {[false, true].map((miss) => (
            <div
              key={String(miss)}
              style={{
                background: "#18181a",
                borderRadius: 33,
                padding: "24px 23px",
                flex: 1,
                position: "relative",
              }}
            >
              <div
                style={{
                  fontSize: 23,
                  fontWeight: 700,
                  textAlign: "center",
                  color: miss ? "#ff5e5e" : "#60cc77",
                  marginBottom: 22,
                }}
              >
                {miss ? "Miss Next" : "Attend Next"}
              </div>
              <div className="row">
                <span
                  className="app-pill"
                  style={{ color: "#555", width: 43, height: 43 }}
                >
                  <AppIcon type="minus" size={22} />
                </span>
                <span style={{ fontSize: 30, fontWeight: 700 }}>
                  {miss ? misses : 0}
                </span>
                <span
                  className="app-pill"
                  style={{
                    color: miss ? "#ff5e5e" : "#60cc77",
                    borderColor: miss ? "#ff5e5e77" : "#60cc7777",
                    background: miss ? "#ff5e5e18" : "#60cc7718",
                    width: 47,
                    height: 47,
                  }}
                >
                  <AppIcon type="plus" size={25} />
                </span>
              </div>
              {miss && (
                <>
                  <TactileCursor at={115} x={264} y={107} />
                  <TactileCursor at={275} x={264} y={107} />
                </>
              )}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            gap: 14,
            alignItems: "center",
            marginTop: 25,
            fontSize: 20,
            lineHeight: 1.4,
            color: "#a0a0a8",
          }}
        >
          <AppIcon type="check" size={27} color="#8b78ff" />
          <span>
            {s.on > 0.5
              ? canMiss > 0
                ? `You can miss up to ${canMiss} more ${canMiss === 1 ? "class" : "classes"} before dropping below 75% (with 3-class admin buffer).`
                : "You cannot miss any classes. Your next absence will drop you below 75% (with 3-class admin buffer)."
              : "You must attend the next 5 classes consecutively to recover to 75% attendance."}
          </span>
        </div>
        <div className="app-line" />
        <div className="row">
          <span style={{ fontSize: 20, fontWeight: 500, color: "#8b78ff" }}>
            View 23 class logs & history ›
          </span>
          <AppPill
            style={{
              background: "#8b78ff33",
              borderColor: "#8b78ff88",
              color: "#e2dcff",
              fontSize: 20,
              padding: "11px 18px",
            }}
          >
            <AppIcon type="hide" size={22} />
            Hide
          </AppPill>
        </div>
      </div>
    </div>
  );
};
