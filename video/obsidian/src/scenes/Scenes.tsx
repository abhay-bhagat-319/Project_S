import React from "react";
import { useCurrentFrame } from "remotion";
import { CameraStage } from "../stage/CameraStage";
import { TiltShiftFocus } from "../stage/TiltShiftFocus";
import { TactileCursor } from "../stage/TactileCursor";
import { progress, lerp, EASE_MOVE } from "../timeline";
import { Logo } from "../components/UI";
import { AppBadge, AppFonts } from "../components/AppUI";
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
    p = progress(f, 20, 190, EASE_MOVE);
  return (
    <TiltShiftFocus center={49} width={30} angle={107} blurPx={9}>
      <CameraStage
        duration={240}
        from={{
          x: 40,
          y: 0,
          scale: 2.35,
          rotateX: 23,
          rotateY: -16,
          rotateZ: -10,
        }}
        to={{ x: -35, y: -10, scale: 2.45 }}
      >
        <At x={848} y={420}>
          <div
            style={{
              position: "relative",
              width: 224,
              height: 224,
              borderRadius: "50%",
              boxShadow: "inset 0 1px 0 #ffffff24,0 0 85px #8b78ff0a",
              overflow: "hidden",
            }}
          >
            <AppBadge size={224} />
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                border: "1px solid #ffffff14",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: -120,
                background:
                  "linear-gradient(120deg,transparent 42%,#ddd7ff20 50%,transparent 58%)",
                transform: `translateX(${lerp(-400, 400, p)}px)`,
              }}
            />
          </div>
        </At>
      </CameraStage>
    </TiltShiftFocus>
  );
};
export const AuthScene = () => (
  <TiltShiftFocus center={53} width={34} angle={96} blurPx={8}>
    <CameraStage
      duration={360}
      from={{
        x: -20,
        y: -5,
        scale: 1.28,
        rotateX: 20,
        rotateY: -14,
        rotateZ: -16,
      }}
      to={{ x: -40, y: -20, scale: 1.35 }}
    >
      <At x={650} y={150}>
        <LoginCard />
      </At>
    </CameraStage>
  </TiltShiftFocus>
);
export const CascadeScene = () => {
  const f = useCurrentFrame(),
    p = progress(f, 35, 350, EASE_MOVE);
  return (
    <TiltShiftFocus center={lerp(37, 72, p)} angle={93} width={30} blurPx={9}>
      <CameraStage
        duration={480}
        from={{
          x: 220,
          y: 65,
          scale: 1.26,
          rotateX: 18,
          rotateY: -16,
          rotateZ: -12,
        }}
        to={{ x: -150, y: 30, scale: 1.3 }}
      >
        {[
          { x: 230, y: 40, z: -55, delay: -60, node: <ProfilePanel /> },
          { x: 715, y: 75, z: 0, delay: -25, node: <AttendancePanel /> },
          { x: 1200, y: 110, z: 65, delay: 115, node: <TimetablePanel /> },
        ].map(({ x, y, z, delay, node }, i) => {
          const q = progress(f, delay, 80);
          return (
            <At
              key={i}
              x={x + (1 - q) * 70}
              y={y + (1 - q) * 20}
              z={z}
              style={{ opacity: i < 2 ? 1 : q }}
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
    rackUp = progress(f, 20, 32, EASE_MOVE),
    rackDown = progress(f, 88, 45, EASE_MOVE);
  const focus = lerp(38, 22, rackUp) * (1 - rackDown) + 72 * rackDown;
  return (
    <TiltShiftFocus center={focus} angle={180} width={32} blurPx={8}>
      <CameraStage
        duration={480}
        from={{
          x: 0,
          y: 100,
          scale: 1.13,
          rotateX: 19,
          rotateY: -12,
          rotateZ: -20,
        }}
        to={{ x: -25, y: -125, scale: 1.2 }}
      >
        <At x={640} y={90} z={55}>
          <WhatIfDrawer />
        </At>
        <At x={90} y={-120} z={-105} style={{ opacity: 0.65 }}>
          <AttendancePanel />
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
      center={lerp(42, 69, progress(f, 115, 210, EASE_MOVE))}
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
          rotateZ: -17,
        }}
        to={{ x: -25, y: -15, scale: 1.21 }}
      >
        <At
          x={200}
          y={-40}
          z={-60}
          style={{ filter: `blur(${land * 5}px)`, opacity: 1 - land * 0.2 }}
        >
          <CoursesList />
        </At>
        <At
          x={800}
          y={230 + (1 - land) * 150}
          z={160 * land}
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
export const ExportScene = () => {
  const f = useCurrentFrame();
  return (
    <TiltShiftFocus
      center={lerp(38, 74, progress(f, 100, 115, EASE_MOVE))}
      width={30}
      angle={180}
      blurPx={9}
    >
      <CameraStage
        duration={360}
        from={{
          x: -20,
          y: 10,
          scale: 1.19,
          rotateX: 25,
          rotateY: -12,
          rotateZ: -10,
        }}
        to={{ x: -40, y: -20, scale: 1.24 }}
      >
        <At
          x={480}
          y={-210}
          z={-100}
          style={{ filter: "blur(5px)", opacity: 0.5 }}
        >
          <ScheduleGrid width={850} height={1790} />
        </At>
        <At x={600} y={190} z={130}>
          <ExportModal />
        </At>
      </CameraStage>
    </TiltShiftFocus>
  );
};
export const IdentityScene = () => {
  const f = useCurrentFrame();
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
              rotateZ: -15,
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
              x: 10,
              y: 80,
              scale: 1.22,
              rotateX: 19,
              rotateY: -14,
              rotateZ: -11,
            }}
            to={{ x: -40, y: 55, scale: 1.27 }}
          >
            <At x={390} y={100} z={30}>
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
      <div className="flex items-center" style={{ gap: 26 }}>
        <Logo size={111} />
        <span
          style={{ fontSize: 74, fontWeight: 500, letterSpacing: "-.035em" }}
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
          marginTop: 34,
        }}
      >
        OPEN SOURCE · IISER BHOPAL
      </div>
    </div>
  );
};
