import React from "react";
export const TiltShiftFocus: React.FC<{
  children: React.ReactNode;
  center?: number;
  angle?: number;
  width?: number;
  blurPx?: number;
}> = ({ children, center = 52, angle = 100, width = 30, blurPx = 8 }) => {
  const mask = `linear-gradient(${angle}deg, transparent ${center - width / 2 - 13}%,#000 ${center - width / 2}%,#000 ${center + width / 2}%,transparent ${center + width / 2 + 13}%)`;
  return (
    <>
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: -24,
          filter: `blur(${blurPx}px) brightness(.68)`,
          padding: 24,
        }}
      >
        {children}
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          maskImage: mask,
          WebkitMaskImage: mask,
        }}
      >
        {children}
      </div>
    </>
  );
};
