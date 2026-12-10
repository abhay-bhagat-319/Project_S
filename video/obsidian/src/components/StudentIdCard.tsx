import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, lerp, EASE_MOVE } from "../timeline";
import { Logo } from "./UI";
export const StudentIdCard = () => {
  const f = useCurrentFrame(),
    p = progress(f, 10, 140, EASE_MOVE),
    angle = lerp(-38, 188, p);
  const face: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    borderRadius: 25,
    backfaceVisibility: "hidden",
    WebkitBackfaceVisibility: "hidden",
    overflow: "hidden",
    background: "linear-gradient(135deg,#d4d8e0,#aeb5c0)",
    color: "#232934",
    border: "1px solid #d4d8e04a",
    boxShadow: "0 28px 90px #000b",
  };
  return (
    <div
      style={{
        width: 880,
        height: 548,
        transformStyle: "preserve-3d",
        transform: `rotateY(${angle}deg)`,
        position: "relative",
      }}
    >
      <div style={face}>
        <div style={{ height: 12, background: "#365e50" }} />
        <div style={{ padding: "32px 42px" }}>
          <div
            className="row"
            style={{ justifyContent: "flex-start", gap: 22 }}
          >
            <Logo size={75} />
            <div>
              <div style={{ fontSize: 28, fontWeight: 600 }}>IISER BHOPAL</div>
              <div style={{ fontSize: 15, marginTop: 9, letterSpacing: 1 }}>
                INDIAN INSTITUTE OF SCIENCE EDUCATION AND RESEARCH
              </div>
            </div>
          </div>
          <div
            style={{ height: 1, background: "#27344225", margin: "25px 0" }}
          />
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div>
              <div style={{ fontSize: 15, letterSpacing: 2, color: "#53606e" }}>
                DIGITAL STUDENT ID
              </div>
              <div style={{ fontSize: 36, fontWeight: 600, marginTop: 23 }}>
                Pinkman Jesse Bruce
              </div>
              <div style={{ fontSize: 23, marginTop: 15 }}>
                24148 · BS–MS · Chemistry
              </div>
              <div style={{ fontSize: 18, marginTop: 22, color: "#53606e" }}>
                jesse24@iiserb.ac.in
              </div>
              <div style={{ fontSize: 14, marginTop: 25, color: "#53606e" }}>
                Fictional demo · reference copy
              </div>
            </div>
            <div
              style={{
                width: 126,
                height: 150,
                background: "#9aa4b1",
                borderRadius: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg viewBox="0 0 100 130" width="100" height="130">
                <circle cx="50" cy="42" r="20" fill="#677484" />
                <path d="M12 121V99a38 38 0 0 1 76 0v22" fill="#677484" />
              </svg>
            </div>
          </div>
        </div>
        <Sheen p={p} />
      </div>
      <div style={{ ...face, transform: "rotateY(180deg)" }}>
        <div style={{ padding: 42 }}>
          <div style={{ fontSize: 25, fontWeight: 600 }}>IISER BHOPAL</div>
          <div
            style={{
              fontSize: 18,
              lineHeight: 1.7,
              marginTop: 24,
              maxWidth: 650,
              color: "#45505f",
            }}
          >
            This digital card is a convenient reference.
            <br />
            Please carry your official institute ID when required.
          </div>
          <svg
            width="650"
            height="110"
            viewBox="0 0 650 110"
            style={{ marginTop: 40 }}
          >
            {Array.from({ length: 130 }, (_, i) => (
              <rect
                key={i}
                x={i * 5}
                y="0"
                width={1 + ((i * 7) % 3)}
                height="100"
                fill="#25303e"
              />
            ))}
          </svg>
          <div
            style={{
              fontFamily: "JetBrains Mono",
              fontSize: 18,
              letterSpacing: 7,
              marginTop: 14,
            }}
          >
            2 4 1 4 8
          </div>
          <div style={{ fontSize: 16, marginTop: 35, color: "#53606e" }}>
            SYNTHETIC DEMO DATA · REFERENCE ONLY
          </div>
        </div>
        <Sheen p={p} />
      </div>
    </div>
  );
};
const Sheen: React.FC<{ p: number }> = ({ p }) => (
  <>
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "linear-gradient(135deg,transparent,#00000028)",
        pointerEvents: "none",
      }}
    />
    <div
      style={{
        position: "absolute",
        inset: -250,
        background:
          "linear-gradient(115deg,transparent 40%,#d4d8e04a 49%,#d4d8e078 50%,transparent 59%)",
        transform: `translateX(${lerp(-900, 900, p)}px)`,
        mixBlendMode: "soft-light",
      }}
    />
  </>
);
