import React from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import { progress } from "../timeline";
import { TactileCursor } from "../stage/TactileCursor";
import { AppFonts, AppBadge, AppIcon } from "./AppUI";
export const LoginCard = () => {
  const f = useCurrentFrame(),
    morph = progress(f, 115, 32),
    verified = progress(f, 185, 30),
    ring = progress(f, 140, 65),
    press = Math.sin(progress(f, 70, 22) * Math.PI);
  return (
    <div
      className="app-ui"
      style={{ width: 660, height: 790, position: "relative" }}
    >
      <AppFonts />
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 1 - morph,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <AppBadge size={105} lock />
        <div style={{ fontSize: 36, fontWeight: 700, marginTop: 28 }}>
          Welcome to Shiksha
        </div>
        <div className="app-muted" style={{ fontSize: 20, marginTop: 13 }}>
          Log in using your IISERB LDAP credentials
        </div>
        <div
          className="app-card"
          style={{ width: 620, borderRadius: 28, padding: 32, marginTop: 40 }}
        >
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 14 }}>
            LDAP Username
          </div>
          <div className="app-input">
            <AppIcon type="person" size={23} color="#a0a0a8" />
            <span>jesse24</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, margin: "28px 0 14px" }}>
            Password
          </div>
          <div className="app-input">
            <AppIcon type="key" size={23} color="#a0a0a8" />
            <span style={{ flex: 1, fontSize: 21, letterSpacing: 1 }}>
              ••••••••••••
            </span>
            <AppIcon type="eye" size={23} color="#a0a0a8" />
          </div>
          <div
            className="app-cta"
            style={{
              marginTop: 42,
              transform: `scale(${1 - 0.025 * press})`,
              boxShadow: `0 0 ${press * 26}px #8b78ff55`,
            }}
          >
            Log In
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(110deg,transparent,#ffffff25,transparent)",
                transform: `translateX(${(progress(f, 70, 26) * 2 - 1) * 110}%)`,
              }}
            />
          </div>
          <TactileCursor at={70} x={310} y={345} />
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: morph,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <AppBadge size={126} />
        <div style={{ fontSize: 38, fontWeight: 700, marginTop: 35 }}>
          Shiksha Portal
        </div>
        <div className="app-muted" style={{ fontSize: 19, marginTop: 16 }}>
          Secure Mobile Access
        </div>
        <div
          style={{
            position: "absolute",
            top: 570,
            left: 0,
            right: 0,
            display: "flex",
            alignItems: "center",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              position: "relative",
              width: 94,
              height: 94,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Img
              src={staticFile("app/fingerprint.png")}
              style={{
                width: 63,
                height: 64,
                opacity: 1 - 0.12 * verified,
                filter: `drop-shadow(0 0 ${verified * 13}px #8b78ff)`,
              }}
            />
            <svg
              width="94"
              height="94"
              viewBox="0 0 94 94"
              style={{ position: "absolute", inset: 0 }}
            >
              <circle
                cx="47"
                cy="47"
                r="43"
                fill="none"
                stroke="#8b78ff"
                strokeWidth="1.6"
                opacity={0.6 + verified * 0.35}
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={1 - ring}
                transform="rotate(-90 47 47)"
              />
            </svg>
          </div>
          <div style={{ fontSize: 20, marginTop: 23 }}>
            Authenticate with Biometrics
          </div>
        </div>
      </div>
    </div>
  );
};
