import React from "react";
import { Img, staticFile } from "remotion";
export const Logo: React.FC<{ size?: number }> = ({ size = 64 }) => (
  <Img src={staticFile("logo.svg")} style={{ width: size, height: size }} />
);
export const Icon: React.FC<{
  type?: string;
  size?: number;
  color?: string;
}> = ({ type = "check", size = 24, color = "currentColor" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {type === "check" ? (
      <path d="m5 12 4 4L19 6" />
    ) : type === "doc" ? (
      <>
        <path d="M6 3h8l4 4v14H6z" />
        <path d="M14 3v5h4M9 12h6M9 16h6" />
      </>
    ) : type === "arrow" ? (
      <path d="m9 5 7 7-7 7" />
    ) : type === "download" ? (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
      </>
    ) : type === "clock" ? (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ) : type === "plus" ? (
      <path d="M12 5v14M5 12h14" />
    ) : type === "minus" ? (
      <path d="M5 12h14" />
    ) : (
      <>
        <rect x="4" y="7" width="16" height="13" rx="2" />
        <path d="M8 3v7M16 3v7M4 12h16" />
      </>
    )}
  </svg>
);
export const Panel: React.FC<{
  children: React.ReactNode;
  width?: number;
  style?: React.CSSProperties;
  sheet?: boolean;
}> = ({ children, width = 540, style = {}, sheet = false }) => (
  <div
    className={sheet ? "sheet" : "panel"}
    style={{ width, padding: 32, ...style }}
  >
    {children}
  </div>
);
export const Header: React.FC<{
  title: string;
  sub?: string;
  right?: React.ReactNode;
}> = ({ title, sub, right }) => (
  <div className="row" style={{ marginBottom: 26 }}>
    <div>
      <div className="h1">{title}</div>
      {sub && (
        <div className="muted small" style={{ marginTop: 7 }}>
          {sub}
        </div>
      )}
    </div>
    {right}
  </div>
);
export const Button: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ children, style = {} }) => (
  <div className="button" style={style}>
    {children}
  </div>
);
export const Pill: React.FC<{ children: React.ReactNode; color?: string }> = ({
  children,
  color,
}) => (
  <span
    className="pill"
    style={{ color, borderColor: color ? `${color}30` : undefined }}
  >
    {children}
  </span>
);
export const Tick: React.FC<{ glow?: number }> = ({ glow = 1 }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: 29,
      height: 29,
      borderRadius: "50%",
      border: "1px solid #34d39938",
      background: "#34d3990b",
      boxShadow: `0 0 ${18 * glow}px #34d39920`,
    }}
  >
    <Icon size={17} color="#34d399" />
  </div>
);
export const data = [
  {
    code: "CHM317",
    title: "Organic Stereochemistry & Synthesis",
    faculty: "Prof. Walter H. White",
    pct: 92.9,
    slot: "A",
    credits: 4,
  },
  {
    code: "CHM323",
    title: "Crystal Lattice & Coffee Thermodynamics",
    faculty: "Dr. Gale Boetticher",
    pct: 92.3,
    slot: "B",
    credits: 4,
  },
  {
    code: "BIO315",
    title: "Polymer Containment & HDPE Vessels",
    faculty: "Dr. Gustavo Fring",
    pct: 92.3,
    slot: "C",
    credits: 3,
  },
];
