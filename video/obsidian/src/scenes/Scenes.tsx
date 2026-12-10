import React from "react";
import { useCurrentFrame } from "remotion";
import { CameraStage } from "../stage/CameraStage";
import { TiltShiftFocus } from "../stage/TiltShiftFocus";
import { TactileCursor } from "../stage/TactileCursor";
import { progress, lerp, EASE_MOVE, COLORS } from "../timeline";
import { Logo, Panel, Icon } from "../components/UI";
import { LoginCard } from "../components/LoginCard";
import {
  ProfilePanel,
  AttendancePanel,
  TimetablePanel,
} from "../components/Panels";
import { WhatIfDrawer } from "../components/WhatIfDrawer";
import { CoursesList, MarksSheet } from "../components/Courses";
import { ExportModal, ScheduleGrid } from "../components/ExportModal";
import { StudentIdCard } from "../components/StudentIdCard";
import { DocumentsStack } from "../components/DocumentsStack";
const At: React.FC<{
  x: number;
  y: number;
  z?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ x, y, z = 0, style = {}, children }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      transform: `translateZ(${z}px)`,
      transformStyle: "preserve-3d",
      ...style,
    }}
  >
    {children}
  </div>
);
export const LogoWake = () => {
  const f = useCurrentFrame(),
    sweep = progress(f, 20, 190, EASE_MOVE);
  return (
    <TiltShiftFocus center={46} width={30} angle={107} blurPx={9}>
      <CameraStage
        duration={240}
        from={{
          x: 80,
          y: 30,
          scale: 2.35,
          rotateX: 23,
          rotateY: -16,
          rotateZ: -18,
        }}
        to={{ x: -30, y: 0, scale: 2.45 }}
      >
        <At x={770} y={365}>
          <Panel
            width={1550}
            style={{
              height: 940,
              padding: 60,
              background: "linear-gradient(125deg,#0c0d10,#08090b 70%)",
            }}
          >
            <div
              className="row"
              style={{ justifyContent: "flex-start", gap: 28 }}
            >
              <div
                style={{
                  position: "relative",
                  width: 112,
                  height: 112,
                  borderRadius: 29,
                  border: "1px solid #ffffff20",
                  background:
                    "radial-gradient(ellipse at 40% 40%,#8b7cf61a,#08090b 78%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "inset 0 1px 0 #ffffff17,0 0 50px #8b7cf60b",
                  overflow: "hidden",
                }}
              >
                <Logo size={82} />
                <div
                  style={{
                    position: "absolute",
                    inset: -40,
                    background:
                      "linear-gradient(120deg,transparent 40%,#ddd7ff23 50%,transparent 60%)",
                    transform: `translateX(${lerp(-150, 150, sweep)}px)`,
                  }}
                />
              </div>
              <div style={{ fontSize: 36, fontWeight: 500 }}>Project_S</div>
              <div
                style={{
                  marginLeft: 140,
                  display: "flex",
                  gap: 50,
                  color: "#565b66",
                  fontSize: 19,
                }}
              >
                <span>Your campus</span>
                <span>Your semester</span>
              </div>
            </div>
            <div className="line" style={{ marginTop: 55 }} />
            <div
              className="row"
              style={{
                justifyContent: "flex-start",
                gap: 30,
                marginTop: 60,
                opacity: 0.28,
              }}
            >
              {[280, 440, 280].map((w, i) => (
                <div className="card" key={i} style={{ width: w, height: 450 }}>
                  <div
                    style={{
                      height: 8,
                      width: "45%",
                      background: "#8a8f9a20",
                      borderRadius: 5,
                    }}
                  />
                </div>
              ))}
            </div>
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                height: 1,
                background: `linear-gradient(90deg,transparent ${Math.max(0, sweep * 100 - 25)}%,#ffffff4a ${sweep * 100}%,transparent ${Math.min(100, sweep * 100 + 25)}%)`,
              }}
            />
          </Panel>
        </At>
      </CameraStage>
    </TiltShiftFocus>
  );
};
export const AuthScene = () => (
  <TiltShiftFocus center={52} width={34} angle={96} blurPx={8}>
    <CameraStage
      duration={360}
      from={{
        x: -70,
        y: -20,
        scale: 1.55,
        rotateX: 20,
        rotateY: -14,
        rotateZ: -16,
      }}
      to={{ x: -105, y: -36, scale: 1.65 }}
    >
      <At x={650} y={200}>
        <LoginCard />
      </At>
      <At x={1340} y={270} z={-90}>
        <Panel width={540} style={{ height: 690, opacity: 0.35 }}>
          <div className="h2">Academic workspace</div>
          <div className="line" />
          <div className="meta">IISER BHOPAL</div>
          <div style={{ marginTop: 70 }}>
            <ScheduleGrid width={470} height={400} />
          </div>
        </Panel>
      </At>
    </CameraStage>
  </TiltShiftFocus>
);
export const CascadeScene = () => {
  const f = useCurrentFrame(),
    p = progress(f, 70, 320, EASE_MOVE);
  return (
    <TiltShiftFocus center={lerp(30, 73, p)} angle={93} width={28} blurPx={9}>
      <CameraStage
        duration={480}
        from={{
          x: 170,
          y: 0,
          scale: 1.07,
          rotateX: 18,
          rotateY: -16,
          rotateZ: -15,
        }}
        to={{ x: -165, y: -35, scale: 1.1 }}
      >
        {[
          { x: 175, y: 145, z: -70, delay: 0, node: <ProfilePanel /> },
          { x: 740, y: 185, z: 0, delay: 75, node: <AttendancePanel /> },
          { x: 1310, y: 245, z: 75, delay: 155, node: <TimetablePanel /> },
        ].map(({ x, y, z, delay, node }, i) => {
          const q = progress(f, delay, 65);
          return (
            <At
              key={i}
              x={x + (1 - q) * 130}
              y={y + (1 - q) * 30}
              z={z}
              style={{ opacity: q }}
            >
              {node}
            </At>
          );
        })}
      </CameraStage>
    </TiltShiftFocus>
  );
};
export const WhatIfScene = () => {
  const f = useCurrentFrame(),
    rack = progress(f, 195, 80, EASE_MOVE);
  return (
    <TiltShiftFocus
      center={lerp(74, 23, rack)}
      angle={180}
      width={33}
      blurPx={8}
    >
      <CameraStage
        duration={480}
        from={{
          x: -12,
          y: 38,
          scale: 1.22,
          rotateX: 19,
          rotateY: -12,
          rotateZ: -17,
        }}
        to={{ x: -38, y: 185, scale: 1.28 }}
      >
        <At x={440} y={160} z={55}>
          <WhatIfDrawer />
        </At>
        <At x={75} y={100} z={-90}>
          <Panel width={310} style={{ height: 890, opacity: 0.5 }}>
            <div className="h2">Attendance</div>
            <div className="line" />
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="card"
                style={{ marginTop: 18, height: 150 }}
              >
                <span className="mono muted" style={{ fontSize: 13 }}>
                  CHM{317 + i * 3}
                </span>
              </div>
            ))}
          </Panel>
        </At>
      </CameraStage>
    </TiltShiftFocus>
  );
};
export const MarksScene = () => {
  const f = useCurrentFrame(),
    land = progress(f, 75, 52);
  return (
    <TiltShiftFocus
      center={lerp(40, 69, progress(f, 115, 210, EASE_MOVE))}
      width={30}
      angle={180}
      blurPx={9}
    >
      <CameraStage
        duration={420}
        from={{
          x: 30,
          y: -5,
          scale: 1.14,
          rotateX: 20,
          rotateY: -15,
          rotateZ: -16,
        }}
        to={{ x: -25, y: -15, scale: 1.21 }}
      >
        <At
          x={170}
          y={90}
          z={-60}
          style={{ filter: `blur(${land * 5}px)`, opacity: 1 - land * 0.3 }}
        >
          <CoursesList />
        </At>
        <At
          x={760}
          y={245 + (1 - land) * 150}
          z={130 * land}
          style={{ opacity: land }}
        >
          <MarksSheet />
        </At>
        <At x={200} y={310}>
          <TactileCursor at={75} x={260} y={165} />
        </At>
      </CameraStage>
    </TiltShiftFocus>
  );
};
export const ExportScene = () => (
  <TiltShiftFocus
    center={lerp(38, 74, progress(useCurrentFrame(), 100, 115, EASE_MOVE))}
    width={30}
    angle={180}
    blurPx={9}
  >
    <CameraStage
      duration={360}
      from={{
        x: -20,
        y: 10,
        scale: 1.22,
        rotateX: 25,
        rotateY: -12,
        rotateZ: -14,
      }}
      to={{ x: -40, y: -20, scale: 1.29 }}
    >
      <At x={80} y={80} z={-100} style={{ filter: "blur(5px)", opacity: 0.5 }}>
        <Panel width={1650} style={{ height: 1000, padding: 45 }}>
          <div className="h1" style={{ marginBottom: 40 }}>
            Your week at a glance
          </div>
          <ScheduleGrid width={1550} height={810} />
        </Panel>
      </At>
      <At x={610} y={210} z={100}>
        <ExportModal />
      </At>
    </CameraStage>
  </TiltShiftFocus>
);
export const IdentityScene = () => {
  const f = useCurrentFrame(),
    dip = progress(f, 151, 13) * (1 - progress(f, 166, 13));
  return (
    <>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 1 - progress(f, 153, 12),
        }}
      >
        <TiltShiftFocus center={52} width={34} angle={106} blurPx={7}>
          <CameraStage
            duration={165}
            from={{
              x: 0,
              y: 30,
              scale: 1.53,
              rotateX: 16,
              rotateY: 0,
              rotateZ: -14,
            }}
            to={{ x: -30, y: 0, scale: 1.6 }}
          >
            <At x={540} y={270}>
              <StudentIdCard />
            </At>
          </CameraStage>
        </TiltShiftFocus>
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: progress(f, 165, 15),
        }}
      >
        <TiltShiftFocus
          center={lerp(35, 73, progress(f, 170, 100, EASE_MOVE))}
          width={30}
          angle={180}
          blurPx={8}
        >
          <CameraStage
            duration={300}
            from={{
              x: 15,
              y: 0,
              scale: 1.17,
              rotateX: 19,
              rotateY: -14,
              rotateZ: -16,
            }}
            to={{ x: -35, y: -25, scale: 1.22 }}
          >
            <At x={400} y={235} z={30}>
              <DocumentsStack />
            </At>
          </CameraStage>
        </TiltShiftFocus>
      </div>
    </>
  );
};
export const ArchitectureScene = () => {
  const f = useCurrentFrame();
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center"
      style={{
        transform: `scale(${lerp(0.985, 1, progress(f, 0, 240, EASE_MOVE))})`,
      }}
    >
      <div
        style={{
          fontSize: 58,
          fontWeight: 500,
          letterSpacing: "-.035em",
          opacity: progress(f, 8, 30),
          transform: `translateY(${8 * (1 - progress(f, 8, 30))}px)`,
        }}
      >
        No Project_S backend.
      </div>
      <div
        className="muted"
        style={{ fontSize: 25, marginTop: 25, opacity: progress(f, 26, 30) }}
      >
        Direct to IISERB. Cached offline on your device.
      </div>
      <div
        style={{
          fontSize: 16,
          color: "#565b66",
          marginTop: 33,
          letterSpacing: 0,
          opacity: progress(f, 60, 30),
        }}
      >
        Fresh data requires a connection. Downloaded reports remain available
        offline.
      </div>
    </div>
  );
};
export const LockupScene = () => {
  const f = useCurrentFrame();
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center"
      style={{
        opacity: progress(f, 0, 36) * (1 - progress(f, 264, 35)),
        background: `radial-gradient(ellipse at 50% 48%,rgba(139,124,246,${0.045 * (1 - progress(f, 60, 204))}) 0%,transparent 40%)`,
      }}
    >
      <div className="flex items-center" style={{ gap: 21 }}>
        <Logo size={91} />
        <span
          style={{ fontSize: 61, fontWeight: 500, letterSpacing: "-.035em" }}
        >
          Project_S
        </span>
      </div>
      <div
        className="mono"
        style={{
          fontSize: 14,
          color: "#6b707c",
          letterSpacing: ".22em",
          marginTop: 28,
        }}
      >
        OPEN SOURCE · IISER BHOPAL
      </div>
    </div>
  );
};
