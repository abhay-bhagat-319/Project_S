import React from "react";
import { useCurrentFrame } from "remotion";
import { Panel, Header, Icon, Tick } from "./UI";
import { progress, COLORS } from "../timeline";
export const DocumentsStack = () => {
  const f = useCurrentFrame();
  return (
    <Panel width={1110} style={{ padding: 44 }}>
      <Header
        title="Schedules & Grade Reports"
        sub="Downloaded. Ready when you are."
        right={
          <span className="pill" style={{ color: COLORS.emerald }}>
            Offline cache
          </span>
        }
      />
      {[
        ["Academic Calendar 2026", "412 KB"],
        ["Class Time Table 2026–27", "860 KB"],
        ["Mid Semester Exam Schedule", "310 KB"],
        ["Cumulative Grade Report", "1.2 MB"],
      ].map(([title, size], i) => {
        const p = progress(f, 165 + i * 7, 24);
        return (
          <div
            className="card row"
            key={title}
            style={{
              marginTop: 14,
              padding: "20px 24px",
              opacity: p,
              transform: `translateY(${(1 - p) * 20}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
              <span className="icon-box">
                <Icon type="doc" size={22} color="#a69cd9" />
              </span>
              <div>
                <div style={{ fontSize: 25, fontWeight: 500 }}>{title}</div>
                <div className="meta" style={{ marginTop: 8 }}>
                  PDF · {size} · On this device
                </div>
              </div>
            </div>
            <Tick glow={1 + Math.sin((f - i * 7) / 13) * 0.3} />
          </div>
        );
      })}
      <div className="meta" style={{ marginTop: 24 }}>
        Illustrative document sizes · fictional demo records
      </div>
    </Panel>
  );
};
