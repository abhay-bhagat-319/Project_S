import React from "react";
import { useCurrentFrame } from "remotion";
import { progress, lerp, COLORS } from "../timeline";
import { Panel, Logo, Button, Icon } from "./UI";
import { TactileCursor } from "../stage/TactileCursor";
export const LoginCard = () => {
  const f = useCurrentFrame(),
    morph = progress(f, 115, 35),
    verified = progress(f, 185, 30),
    ring = progress(f, 133, 70),
    press = Math.sin(progress(f, 70, 22) * Math.PI);
  return (
    <Panel width={660} style={{ padding: 52, minHeight: 640 }}>
      <div
        style={{
          opacity: 1 - morph,
          transform: `translateY(${-20 * morph}px)`,
        }}
      >
        <Logo size={64} />
        <div
          style={{
            fontSize: 42,
            fontWeight: 600,
            marginTop: 28,
            marginBottom: 12,
          }}
        >
          Welcome to Shiksha
        </div>
        <div className="muted small">IISER Bhopal · Student portal</div>
        <div className="input" style={{ marginTop: 32 }}>
          <div className="field-label">Username</div>
          <span style={{ fontSize: 22 }}>Jesse04</span>
        </div>
        <div className="input">
          <div className="field-label">Password</div>
          <span style={{ fontSize: 20, letterSpacing: 5 }}>••••••••••••</span>
        </div>
        <Button
          style={{
            marginTop: 28,
            transform: `scale(${1 - 0.025 * press})`,
            boxShadow: `inset 0 1px 0 #ffffff20,0 0 ${press * 30}px #8b7cf62a`,
          }}
        >
          Log In <Icon type="arrow" size={18} />
        </Button>
        <div className="meta" style={{ textAlign: "center", marginTop: 24 }}>
          Direct institute authentication
        </div>
        <TactileCursor at={70} x={330} y={480} />
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          opacity: morph,
          background:
            "radial-gradient(ellipse at 50% 40%,#8b7cf608,transparent 70%)",
        }}
      >
        <div className="pill muted" style={{ marginBottom: 32, fontSize: 14 }}>
          AFTER YOUR INITIAL SIGN-IN
        </div>
        <svg width="190" height="190" viewBox="0 0 180 180">
          <circle
            cx="90"
            cy="90"
            r="81"
            stroke="#ffffff08"
            strokeWidth="1"
            fill="none"
          />
          <circle
            cx="90"
            cy="90"
            r="81"
            stroke={verified ? COLORS.emerald : COLORS.violet}
            strokeWidth="2"
            fill="none"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - ring}
            transform="rotate(-90 90 90)"
          />
          {[
            "M57 93c0-45 66-45 66 0 0 24-7 44-17 58",
            "M68 117V90c0-28 44-28 44 0 0 26-9 42-16 52",
            "M79 127V90c0-14 22-14 22 0 0 20-5 35-10 43",
            "M46 110V91c0-59 88-59 88 0 0 29-7 46-13 59",
            "M90 90v22",
          ].map((d, i) => (
            <path
              key={i}
              d={d}
              fill="none"
              stroke="#a99dfa"
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity={1 - verified}
            />
          ))}
          <path
            d="m57 92 22 21 45-47"
            fill="none"
            stroke={COLORS.emerald}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - verified}
          />
        </svg>
        <div style={{ fontSize: 32, fontWeight: 500, marginTop: 35 }}>
          {f >= 185 ? "You’re in." : "Unlock with biometrics"}
        </div>
        <div className="muted small" style={{ marginTop: 14 }}>
          Your device. Your access.
        </div>
        <div className="meta" style={{ marginTop: 25 }}>
          Biometric interaction · stylized visualization
        </div>
      </div>
    </Panel>
  );
};
