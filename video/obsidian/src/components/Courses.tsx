import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, COLORS } from "../timeline";
import { Panel, Header, Pill, Icon, data } from "./UI";
export const CoursesList = () => (
  <Panel width={665}>
    <Header title="My Courses" sub="Credits, faculty and the full picture" />
    {data.map((d) => (
      <div
        className="card"
        key={d.code}
        style={{ marginBottom: 18, padding: 25 }}
      >
        <div className="row">
          <span className="mono" style={{ fontSize: 17, color: COLORS.violet }}>
            {d.code}
          </span>
          <span className="meta">
            Slot {d.slot} · {d.credits} credits
          </span>
        </div>
        <div
          style={{
            fontSize: 26,
            lineHeight: 1.3,
            margin: "18px 0 12px",
            fontWeight: 500,
          }}
        >
          {d.title}
        </div>
        <div className="muted small" style={{ fontSize: 17 }}>
          {d.faculty}
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 23 }}>
          <Pill>
            Course Info <Icon size={13} type="arrow" />
          </Pill>
          <Pill>
            Marks <Icon size={13} type="arrow" />
          </Pill>
          <Pill>SRS</Pill>
        </div>
      </div>
    ))}
  </Panel>
);
export const MarksSheet = () => {
  const f = useCurrentFrame();
  return (
    <Panel width={780} sheet style={{ padding: 40 }}>
      <div className="row">
        <span className="mono" style={{ fontSize: 16, color: COLORS.violet }}>
          CHM317
        </span>
        <span className="meta">×</span>
      </div>
      <div className="h1" style={{ marginTop: 17, fontSize: 33 }}>
        Course Evaluation & Marks
      </div>
      <div className="muted small" style={{ marginTop: 12, fontSize: 17 }}>
        Organic Stereochemistry & Synthesis
      </div>
      <div className="line" />
      <div className="row meta" style={{ margin: "0 4px 12px" }}>
        <span>ASSESSMENT</span>
        <span>SCORE</span>
      </div>
      {[
        ["Quiz 1 — Enantiomers", "19.5", "20"],
        ["Mid-Semester Exam", "29.5", "30"],
        ["Lab 1 — Recrystallization", "14.5", "15"],
        ["Project — Methylamine Kinetics", "9.5", "10"],
      ].map((x, i) => {
        const p = progress(f, 100 + i * 9, 26);
        return (
          <div
            key={x[0]}
            className="row"
            style={{
              opacity: p,
              transform: `translateY(${(1 - p) * 14}px)`,
              padding: "25px 3px",
              borderBottom: "1px solid #ffffff0a",
            }}
          >
            <div>
              <div style={{ fontSize: 24, fontWeight: 500 }}>{x[0]}</div>
              <div className="meta" style={{ marginTop: 10 }}>
                Uploaded · instructor evaluation
              </div>
            </div>
            <div
              style={{ whiteSpace: "nowrap", fontSize: 30, fontWeight: 500 }}
            >
              {x[1]}
              <span className="muted" style={{ fontSize: 18 }}>
                {" "}
                / {x[2]}
              </span>
            </div>
          </div>
        );
      })}
      <div className="row" style={{ marginTop: 29 }}>
        <span className="meta">Demo scores · fictional student data</span>
        <Pill color={COLORS.emerald}>Up to date</Pill>
      </div>
    </Panel>
  );
};
