import React from "react";
import { useCurrentFrame } from "remotion";
import { progress } from "../timeline";
import { Screen, AppFonts, AppIcon, AppPill, Badge, courses } from "./AppUI";
export const CoursesList = () => (
  <Screen title="My Courses" active={2}>
    <div className="app-content">
      {courses.map((d) => (
        <div
          key={d.code}
          className="app-card"
          style={{ padding: 22, marginBottom: 22, borderRadius: 32 }}
        >
          <div className="row" style={{ gap: 10 }}>
            <Badge code={d.code} color={d.color} />
            <div style={{ display: "flex", gap: 9 }}>
              <AppPill
                style={{ fontSize: 14, padding: "6px 10px", color: "#a0a0a8" }}
              >
                Slot {d.slot}
              </AppPill>
              <AppPill
                style={{ fontSize: 14, padding: "6px 10px", color: "#a0a0a8" }}
              >
                {d.credits} Cr
              </AppPill>
            </div>
          </div>
          <div className="app-course-title" style={{ margin: "19px 0 12px" }}>
            {d.title}
          </div>
          <div
            className="app-muted"
            style={{
              fontSize: 17,
              display: "flex",
              gap: 8,
              alignItems: "center",
            }}
          >
            <AppIcon type="person" size={18} />
            {d.faculty}
          </div>
          <div className="app-line" style={{ margin: "21px 0" }} />
          <div className="app-buttons">
            {[
              ["info", "Course Info"],
              ["marks", "Marks"],
              ["share", "SRS"],
            ].map(([i, t]) => (
              <AppPill
                key={t}
                style={{ fontSize: 15, padding: "10px 12px", flex: 1 }}
              >
                <AppIcon type={i} size={17} />
                {t}
              </AppPill>
            ))}
          </div>
        </div>
      ))}
    </div>
  </Screen>
);
export const MarksSheet = () => {
  const f = useCurrentFrame();
  return (
    <div
      className="app-ui app-card"
      style={{
        width: 700,
        borderRadius: "42px 42px 24px 24px",
        padding: 35,
        position: "relative",
        background: "#1f1f23",
        boxShadow: "0 35px 95px #000b",
      }}
    >
      <AppFonts />
      <div
        style={{
          height: 8,
          width: 76,
          borderRadius: 10,
          background: "#ffffff10",
          margin: "-18px auto 26px",
        }}
      />
      <div className="row" style={{ alignItems: "center", gap: 18 }}>
        <span
          style={{
            width: 61,
            height: 61,
            borderRadius: "50%",
            background: "#8b78ff26",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#8b78ff",
          }}
        >
          <AppIcon type="marks" size={32} />
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ color: "#8b78ff", fontSize: 22, fontWeight: 700 }}>
            CHM317
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 5 }}>
            Course Evaluation & Marks
          </div>
        </div>
        <span
          style={{
            width: 47,
            height: 47,
            borderRadius: "50%",
            background: "#ffffff0b",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AppIcon type="x" size={29} />
        </span>
      </div>
      <div
        className="app-muted"
        style={{
          fontSize: 23,
          fontWeight: 700,
          marginTop: 22,
          marginBottom: 27,
        }}
      >
        Organic Stereochemistry & Synthesis
      </div>
      <div
        style={{
          borderRadius: 34,
          background: "#19191b",
          border: "1px solid #ffffff14",
          padding: "26px 24px",
        }}
      >
        <div className="row" style={{ gap: 12 }}>
          <span style={{ fontSize: 24, fontWeight: 700 }}>Uploaded Scores</span>
          <span className="app-muted" style={{ fontSize: 16 }}>
            Updated Dec 10, 3:53 PM
          </span>
        </div>
        <div className="app-line" style={{ margin: "20px 0 15px" }} />
        {[
          [
            "Quiz 1 – Enantiomers",
            "Apply yourself — spotless chirality proof",
            "19.5 / 20",
          ],
          ["Mid-Sem Exam", "99.1% batch top yield", "29.5 / 30"],
          [
            "Lab 1 – Recrystallization",
            "Characteristic cobalt-blue crystals",
            "14.5 / 15",
          ],
          ["Project – Methylamine Kinetics", "", "9.5 / 10"],
        ].map(([t, sub, score], i) => {
          const p = progress(f, 100 + i * 9, 26);
          return (
            <div
              key={t}
              style={{
                opacity: p,
                transform: `translateY(${(1 - p) * 12}px)`,
                padding: "23px 0",
                borderBottom: i === 3 ? "none" : "1px solid #ffffff16",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 18,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 23, fontWeight: 700 }}>{t}</div>
                {sub && (
                  <div
                    style={{
                      fontSize: 20,
                      color: "#e2dcff",
                      marginTop: 10,
                      lineHeight: 1.35,
                    }}
                  >
                    {sub}
                  </div>
                )}
              </div>
              <span
                style={{ fontSize: 24, fontWeight: 700, whiteSpace: "nowrap" }}
              >
                {score}
              </span>
            </div>
          );
        })}
      </div>
      <div
        style={{
          marginTop: 22,
          border: "1px solid #8b78ff",
          background: "#8b78ff33",
          borderRadius: 9999,
          height: 74,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 13,
          color: "#8b78ff",
          fontSize: 24,
          fontWeight: 700,
        }}
      >
        <AppIcon type="reset" size={25} />
        Refresh Marks
      </div>
    </div>
  );
};
