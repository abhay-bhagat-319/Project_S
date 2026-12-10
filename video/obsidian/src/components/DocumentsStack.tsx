import React from "react";
import { useCurrentFrame } from "remotion";
import { progress } from "../timeline";
import { Screen, AppIcon, AppPill } from "./AppUI";
const schedule = [
  ["Academic Calendar 2026", "PDF · 412 KB", "calendar", true],
  ["Academic Calendar 2026 (1st Year)", "PDF Document", "calendar", false],
  ["Class Time Table 2026-27", "PDF · 860 KB", "calendar", true],
  ["Mid Semester Exam Schedule", "PDF · 310 KB", "doc", true],
  ["End Semester Exam Schedule", "PDF Document", "doc", false],
  ["Re-examination Schedule", "PDF Document", "doc", false],
  ["Holidays Calendar 2026", "PDF · 2.1 MB", "gear", true],
  ["Holidays Calendar 2027", "PDF Document", "gear", false],
] as const;
const reports = [
  ["Cumulative Grade Report\n(2025-2026-2)", "PDF · 1.2 MB", "doc", true],
  ["Semester Grade Report\n(2025-2026-2)", "PDF · 412 KB", "doc", true],
  ["Semester Grade Report\n(2025-2026-1)", "PDF · 860 KB", "doc", false],
  ["Semester Grade Report\n(2024-2025-2)", "PDF · 310 KB", "doc", false],
] as const;
export const DocumentsStack = () => {
  const f = useCurrentFrame();
  return (
    <div
      style={{
        display: "flex",
        gap: 32,
        width: 1112,
        transformStyle: "preserve-3d",
      }}
    >
      {[false, true].map((report, j) => (
        <Screen
          key={j}
          header={
            <div
              className="app-header"
              style={{
                justifyContent: "space-between",
                height: 77,
                fontSize: 22,
              }}
            >
              <AppIcon type="chevron" size={24} />
              <b>{report ? "Grade Reports" : "Academic Schedules"}</b>
              <span
                className="app-pill"
                style={{
                  padding: 9,
                  color: "#8b78ff",
                  background: "#8b78ff12",
                }}
              >
                <AppIcon type="reset" size={22} />
              </span>
            </div>
          }
        >
          <div className="app-content" style={{ padding: "18px 23px" }}>
            {!report && (
              <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
                {["All", "Calendars", "Timetable", "Exams"].map((t, i) => (
                  <AppPill
                    key={t}
                    style={{
                      background: i === 0 ? "#e2dcff" : "#232326",
                      color: i === 0 ? "#17171a" : "#a0a0a8",
                      fontSize: 14,
                      padding: "8px 12px",
                    }}
                  >
                    {t}
                  </AppPill>
                ))}
              </div>
            )}
            {(report ? reports : schedule).map(([t, size, icon, cached], i) => {
              const p = progress(f, 165 + i * 4, 20);
              return (
                <div
                  key={t}
                  className="app-card"
                  style={{
                    borderRadius: 23,
                    padding: "20px 19px",
                    marginBottom: 17,
                    display: "flex",
                    alignItems: "center",
                    gap: 18,
                    opacity: p,
                    transform: `translateY(${(1 - p) * 16}px)`,
                  }}
                >
                  <AppIcon
                    type={icon}
                    size={28}
                    color={
                      i === 0 && report
                        ? "#f99fc6"
                        : i === 3 && !report
                          ? "#f99fc6"
                          : "#8b78ff"
                    }
                  />
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontSize: 19,
                        fontWeight: 500,
                        whiteSpace: "pre-line",
                        lineHeight: 1.4,
                      }}
                    >
                      {t}
                    </div>
                    <div
                      style={{ color: "#a0a0a8", fontSize: 15, marginTop: 5 }}
                    >
                      {size}
                    </div>
                  </div>
                  {cached ? (
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: "#60cc7733",
                        color: "#60cc77",
                        padding: 5,
                        display: "flex",
                        boxShadow: `0 0 ${9 + Math.sin(f / 12) * 3}px #60cc7710`,
                      }}
                    >
                      <AppIcon type="check" size={17} />
                    </span>
                  ) : (
                    <span className="app-muted">›</span>
                  )}
                </div>
              );
            })}
          </div>
        </Screen>
      ))}
    </div>
  );
};
