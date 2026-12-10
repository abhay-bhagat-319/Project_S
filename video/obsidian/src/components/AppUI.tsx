import React from "react";
import { Img, staticFile } from "remotion";
import { Icon, Logo } from "./UI";
export const AppFonts = () => (
  <style>
    {[400, 500, 700]
      .map(
        (w) =>
          `@font-face{font-family:Roboto;font-weight:${w};src:url('${staticFile(`fonts/roboto-latin-${w}-normal.woff2`)}') format('woff2');font-display:block}`,
      )
      .join("")}
  </style>
);
export const AppIcon: React.FC<{
  type?: string;
  size?: number;
  color?: string;
}> = ({ type = "person", size = 25, color = "currentColor" }) => {
  const paths: Record<string, React.ReactNode> = {
    person: (
      <>
        <circle cx="12" cy="7" r="3.5" />
        <path d="M4 21v-3a8 8 0 0 1 16 0v3" />
      </>
    ),
    book: (
      <>
        <path d="M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-2-1-6-2-10 1Z" />
        <path d="M12 5v15" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="10" />
        <ellipse cx="12" cy="12" rx="4.5" ry="10" />
        <path d="M2 12h20" />
      </>
    ),
    gear: (
      <>
        <path d="m9 2-.8 3-2 .9L3.3 5 1.8 8l2.1 2v3.9L2 16l1.6 2.8 2.9-.8 2 .9.7 3h3.5l.9-3 2-.9 2.8.8L20 16l-2-2.1V10l2-2-1.6-3-2.9.9-2-.9-.8-3Z" />
        <circle cx="10.8" cy="12" r="3.2" />
      </>
    ),
    key: (
      <>
        <circle cx="7" cy="8" r="4" />
        <path d="m10 11 10 10m-4-4 3-3m-6 0 3-3" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    lock: (
      <>
        <rect
          x="5"
          y="10"
          width="14"
          height="12"
          rx="3"
          fill="currentColor"
          stroke="none"
        />
        <path d="M8 10V6a4 4 0 0 1 8 0v4" strokeWidth="2.4" />
      </>
    ),
    table: (
      <>
        <rect x="2" y="4" width="20" height="16" rx="1" />
        <path d="M2 9h20M2 14h20M8 9v11" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 10v7M12 7v.1" />
      </>
    ),
    marks: (
      <>
        <path d="M3 21V11h5v10M9 21V6h5v15M15 21V2h5v19M1 21h22" />
      </>
    ),
    share: (
      <>
        <path d="M12 15V2m-5 5 5-5 5 5M7 10H4v12h16V10h-3" />
      </>
    ),
    edit: (
      <>
        <path d="M13 4H3v17h17V11M10 13l1-5 8-7 4 4-8 7-5 1Z" />
      </>
    ),
    reset: <path d="M6 5 1 9l5 4V9c11-3 17 3 14 11 7-12-2-19-14-16V1" />,
    chevron: <path d="m14 4-8 8 8 8" />,
    hide: <path d="m5 15 7-7 7 7" />,
    x: <path d="m5 5 14 14M5 19 19 5" />,
    phone: <rect x="6" y="2" width="12" height="20" rx="2" />,
    horizontal: <rect x="2" y="6" width="20" height="12" rx="2" />,
  };
  return paths[type] ? (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[type]}
    </svg>
  ) : (
    <Icon type={type} size={size} color={color} />
  );
};
export const AppPill: React.FC<{
  children: React.ReactNode;
  active?: boolean;
  style?: React.CSSProperties;
}> = ({ children, active = false, style = {} }) => (
  <span
    className={`app-pill ${active ? "app-primary" : ""}`}
    style={{ padding: "8px 14px", fontSize: 17, ...style }}
  >
    {children}
  </span>
);
export const Badge: React.FC<{ code: string; color: string }> = ({
  code,
  color,
}) => (
  <span className="app-badge" style={{ background: color }}>
    {code}
  </span>
);
export const AppDock: React.FC<{ active?: number }> = ({ active = 0 }) => (
  <div className="app-dock">
    {["person", "calendar", "book", "globe", "gear"].map((t, i) => (
      <div
        key={t}
        className="app-nav-icon"
        style={{
          background: i === active ? "#8b78ff" : "transparent",
          border: i === active ? "1px solid #b1a8ff" : "none",
          color: i === active ? "#fff" : "#e2e2e7",
        }}
      >
        <AppIcon type={t} size={28} />
        {i === 4 && (
          <i
            style={{
              position: "absolute",
              right: 4,
              top: 7,
              width: 8,
              height: 8,
              borderRadius: 10,
              background: "#ffbf00",
            }}
          />
        )}
      </div>
    ))}
  </div>
);
export const Screen: React.FC<{
  children: React.ReactNode;
  active?: number;
  title?: string;
  header?: React.ReactNode;
  style?: React.CSSProperties;
  dock?: boolean;
}> = ({ children, title, header, active = 0, dock = true, style = {} }) => (
  <div className="app-ui app-screen" style={style}>
    <AppFonts />
    {header || (title && <div className="app-header">{title}</div>)}
    {children}
    {dock && <AppDock active={active} />}
  </div>
);
export const AppBadge: React.FC<{ size?: number; lock?: boolean }> = ({
  size = 112,
  lock = false,
}) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      background: "#202026",
      border: "1px solid #ffffff05",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    {lock ? (
      <AppIcon type="lock" size={size * 0.45} color="#8b78ff" />
    ) : (
      <Logo size={size * 0.57} />
    )}
  </div>
);
export const Avatar: React.FC<{ size?: number }> = ({ size = 105 }) => (
  <Img
    src={staticFile("app/jesse-avatar.png")}
    style={{ width: size, height: size, borderRadius: "50%" }}
  />
);
export const courses = [
  {
    code: "CHM317",
    title: "Organic Stereochemistry & Synthesis",
    faculty: "Prof. Walter H. White",
    color: "#9ee6cc",
    slot: "B",
    credits: 4,
    present: 26,
    total: 28,
  },
  {
    code: "CHM353",
    title: "Crystal Lattice & Coffee Thermodynamics",
    faculty: "Dr. Gale Boetticher",
    color: "#93d7ef",
    slot: "A",
    credits: 4,
    present: 24,
    total: 26,
  },
  {
    code: "BIO335",
    title: "Polymer Containment & HDPE Vessels",
    faculty: "Dr. Gustavo Fring",
    color: "#d8ccff",
    slot: "C",
    credits: 3,
    present: 21,
    total: 26,
  },
  {
    code: "PHY312",
    title: "Applied Magnetics & Scrapyards",
    faculty: "Dr. Michael Ehrmantraut",
    color: "#ffcb91",
    slot: "D",
    credits: 4,
    present: 16,
    total: 23,
  },
];
export const ProgressBar: React.FC<{ value: number }> = ({ value }) => (
  <div className="app-track">
    <div className="app-track-fill" style={{ width: `${value}%` }} />
    <span className="app-threshold" />
  </div>
);
export const StatTray: React.FC<{
  total: number;
  present: number;
  absent: number;
  canMiss: number;
}> = ({ total, present, absent, canMiss }) => (
  <div className="app-tray">
    {[
      ["Total", total],
      ["Present", present],
      ["Absent", absent],
      ["Can Miss", `${canMiss} ${canMiss === 1 ? "class" : "classes"}`],
    ].map(([t, v], i) => (
      <div key={t} style={{ textAlign: "center" }}>
        <div className="app-muted" style={{ fontSize: 16, marginBottom: 9 }}>
          {t}
        </div>
        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            color:
              i === 1
                ? "#60cc77"
                : i === 2
                  ? "#ff5e5e"
                  : i === 3
                    ? "#e2dcff"
                    : "#fff",
          }}
        >
          {v}
        </div>
      </div>
    ))}
  </div>
);
