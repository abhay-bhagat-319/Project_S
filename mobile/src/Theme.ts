/**
 * Converts a hex color (`#RGB`, `#RRGGBB`, or `#RRGGBBAA`) to an `rgba(...)` string
 * so translucent tints, borders, and scrims always derive from the central palette.
 */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  let r = 0;
  let g = 0;
  let b = 0;

  if (clean.length === 3 || clean.length === 4) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6 || clean.length === 8) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }

  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

const PALETTE = {
  // Core dark surfaces
  black: '#000000',
  canvas: '#121215',            // Deepest canvas, export SVG background, dark chips
  background: '#151515',        // Opaque deep obsidian app background
  surface: '#1F1F23',           // Elevated charcoal cards and bottom sheets
  surfaceRaised: '#282A35',     // Tooltips, secondary elevated chips/buttons
  surfaceLight: '#FFFFFF',      // High-contrast light surface
  navGlassIos: '#1C1E28',       // Bottom nav blur tint base (iOS)
  navGlassAndroid: '#1A1C26',   // Bottom nav blur tint base (Android)
  overlayDeep: '#05060A',       // Fullscreen lightbox backdrop base

  // Brand & pastel accents
  primary: '#8B78FF',           // Primary violet
  primaryDeep: '#312E81',       // Deep indigo fill (background download pill)
  lavender: '#E2DCFF',          // Pastel lavender
  pink: '#F99FC6',              // Pastel pink
  heart: '#EC4899',             // Rose heart / sponsor accent
  mint: '#60CC77',              // Pastel mint
  cyan: '#06B6D4',              // Cyan sync accent

  // Text
  textPrimary: '#FFFFFF',       // Main headings & emphasis
  textSecondary: '#A0A0A8',     // Subtitles, captions, inactive icons
  textMuted: '#B8B8C2',         // Secondary SVG/axis labels
  textDark: '#121318',          // Dark text on pastel cards

  // Semantic states (single hue per meaning)
  error: '#FF5E5E',             // Alert / danger red
  errorDeep: '#E11D48',         // Deep crimson gradient stop
  success: '#4CD964',           // Success green
  successDeep: '#059669',       // Deep emerald gradient stop / completed pill
  warning: '#FBBF24',           // Warning / break / update amber
  warningSoft: '#FEF08A',       // Soft yellow text on amber surfaces
  info: '#38BDF8',              // Info sky blue (strokes/accents)
  infoFill: '#0284C7',          // Solid info button background
  switchTrackOff: '#767577',    // Inactive Switch track color
  brandWhatsapp: '#25D366',     // Third-party WhatsApp logo green
} as const;

export const Theme = {
  colors: {
    ...PALETTE,

    // Structural dividers, glass fills & modal backdrops derived from PALETTE
    border: withAlpha(PALETTE.textPrimary, 0.08),
    borderSubtle: withAlpha(PALETTE.textPrimary, 0.06),
    borderStrong: withAlpha(PALETTE.textPrimary, 0.14),
    borderGlass: withAlpha(PALETTE.textPrimary, 0.22),
    borderFocus: withAlpha(PALETTE.textPrimary, 0.24),

    surfaceGlassSubtle: withAlpha(PALETTE.textPrimary, 0.04),
    surfaceGlass: withAlpha(PALETTE.textPrimary, 0.06),
    surfaceGlassStrong: withAlpha(PALETTE.textPrimary, 0.10),
    surfaceBorderRaised: '#3F4252',

    overlay: withAlpha(PALETTE.black, 0.65),
    overlayStrong: withAlpha(PALETTE.black, 0.75),
    overlayHeavy: withAlpha(PALETTE.overlayDeep, 0.94),
    scrimSoft: withAlpha(PALETTE.black, 0.25),

    navGlassIos: withAlpha(PALETTE.navGlassIos, 0.72),
    navGlassAndroid: withAlpha(PALETTE.navGlassAndroid, 0.84),

    // Soft semantic & brand tints
    primarySoft: withAlpha(PALETTE.primary, 0.15),
    primaryMuted: withAlpha(PALETTE.primary, 0.22),
    primaryBorder: withAlpha(PALETTE.primary, 0.35),
    primaryStrong: withAlpha(PALETTE.primary, 0.90),

    successSoft: withAlpha(PALETTE.success, 0.15),
    successBorder: withAlpha(PALETTE.success, 0.35),

    errorSoft: withAlpha(PALETTE.error, 0.15),
    errorBorder: withAlpha(PALETTE.error, 0.35),

    warningSoftBg: withAlpha(PALETTE.warning, 0.14),
    warningBorder: withAlpha(PALETTE.warning, 0.32),

    infoSoft: withAlpha(PALETTE.info, 0.15),
    infoBorder: withAlpha(PALETTE.info, 0.30),

    heartSoft: withAlpha(PALETTE.heart, 0.15),
    mintSoft: withAlpha('#D0F0E4', 0.12),
  },

  palettes: {
    courses: [
      '#97F5C9', // Soft Sage & Mint
      '#96DAFF', // Soft Ice & Sky
      '#C6BAFF', // Soft Iris & Lavender
      '#FFC583', // Soft Apricot & Peach
      '#FFE477', // Soft Amber
      '#FF8B99', // Soft Rose & Blush
      '#C7D2FE', // Soft Periwinkle
      '#99F6E4', // Soft Aqua & Teal
      '#C7FA69', // Soft Lime
    ],
    timetable: [
      PALETTE.primary,
      PALETTE.mint,
      PALETTE.pink,
      PALETTE.info,
      PALETTE.warning,
      '#FB7185',
      '#A78BFA',
      '#34D399',
    ],
    sync: [
      PALETTE.primary,
      PALETTE.cyan,
      PALETTE.success,
      PALETTE.lavender,
    ],
    // Authentic physical IISER Bhopal PVC ID card colors (exported SVG)
    idCard: {
      white: PALETTE.surfaceLight,
      bgMid: '#F8FAFC',
      bgEnd: '#EDF1F5',
      border: '#CBD5E1',
      placeholder: '#E5E7EB',
      neutral: '#9CA3AF',
      mutedText: '#6B7280',
      addressLead: '#374151',
      bodyDark: '#1F2937',
      heading: '#111827',
      greenStripe: '#0E8A44',
      headerBlue: '#163D73',
      headerRed: '#9E241B',
      wordmarkBlue: '#1C54A8',
      inkBlue: '#1E3A8A',
    },
  },

  radii: {
    none: 0,
    xs: 3,      // Sheet grab handles, progress bars, tiny dots
    sm: 6,      // Compact tags, checkboxes, small badges
    md: 8,      // Inline chips, compact secondary badges
    lg: 12,     // Inputs, compact tiles, preview boxes
    xl: 14,     // Action buttons, banner rows, icon tiles
    icon: 18,   // Circular header/action icon buttons
    widget: 20, // Small widgets/cards
    cardLg: 20, // Large cards (course cards, modals)
    card: 20,   // Main cards and bottom sheets
    avatar: 50, // Separate circular avatars and hero icon badges (kept round up to 100x100)
    pill: 9999, // Separate fully rounded buttons, tags, and nav capsules
    idCard: 32, // Separate physical CR-80 ID card corner radius (1000-unit SVG viewBox)
  },

  spacing: {
    padding: 20,
    gap: 16,
    gapTight: 8,
  },

  layout: {
    navBarHeight: 66,
    navBarBaseBottom: 14,
    baseScrollBottomPadding: 104,
  },
} as const;

export type AppTheme = typeof Theme;
