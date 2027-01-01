export type ThemeMode = 'dark' | 'light';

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

interface Palette {
  black: string;
  canvas: string;
  background: string;
  surface: string;
  surfaceRaised: string;
  surfaceLight: string;
  navGlassIos: string;
  navGlassAndroid: string;
  overlayDeep: string;

  primary: string;
  primaryDeep: string;
  onPrimary: string;
  lavender: string;
  pink: string;
  heart: string;
  mint: string;
  cyan: string;

  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textDark: string;

  error: string;
  errorDeep: string;
  success: string;
  successDeep: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoFill: string;

  switchTrackOff: string;
  switchOutline: string;
  switchThumbOff: string;
  switchThumbOn: string;
  switchOnIcon: string;
  switchOffIcon: string;

  brandWhatsapp: string;
}

const DARK_PALETTE: Palette = {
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
  primary: '#14b4fc',           // Primary cyan-blue accent
  primaryDeep: '#0B4F75',       // Deep cyan-blue fill (background download pill)
  onPrimary: '#FFFFFF',         // High-contrast foreground on solid dark/semantic buttons
  lavender: '#AEE6FF',          // Soft ice-blue complementary accent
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

  // Material 3 Switch tokens
  switchTrackOff: '#2B2930',
  switchOutline: '#938F99',
  switchThumbOff: '#938F99',
  switchThumbOn: '#FFFFFF',
  switchOnIcon: '#0B6FA4',
  switchOffIcon: '#2B2930',

  brandWhatsapp: '#25D366',     // Third-party WhatsApp logo green
};

const LIGHT_PALETTE: Palette = {
  // Core light surfaces
  black: '#000000',
  canvas: '#F4F4F8',            // Soft cool-neutral canvas
  background: '#F5F5F9',        // App background
  surface: '#FFFFFF',           // Elevated cards and bottom sheets
  surfaceRaised: '#ECECF3',     // Tooltips, secondary elevated chips/buttons
  surfaceLight: '#FFFFFF',      // Pure white surface
  navGlassIos: '#FFFFFF',       // Bottom nav blur tint base (iOS)
  navGlassAndroid: '#F6F6FA',   // Bottom nav blur tint base (Android)
  overlayDeep: '#0F111A',       // Fullscreen lightbox backdrop base

  // Brand & accents tuned for contrast on light surfaces
  primary: '#14b4fc',           // Primary cyan-blue accent
  primaryDeep: '#0B4F75',       // Deep cyan-blue fill (background download pill)
  onPrimary: '#FFFFFF',         // High-contrast foreground on solid dark/semantic buttons
  lavender: '#0284C7',          // Accessible deep cyan-blue accent for light backgrounds
  pink: '#DB2777',              // Accessible rose-pink
  heart: '#DB2777',             // Rose heart / sponsor accent
  mint: '#16A34A',              // Crisp accessible mint/green
  cyan: '#0891B2',              // Accessible cyan sync accent

  // Text
  textPrimary: '#14141A',       // Deep charcoal headings & body
  textSecondary: '#5F606D',     // Subtitles, captions, inactive icons
  textMuted: '#6E707D',         // Secondary SVG/axis labels
  textDark: '#121318',          // Dark text on pastel cards

  // Semantic states
  error: '#E5484D',             // Crisp danger red
  errorDeep: '#BE123C',         // Deep crimson gradient stop
  success: '#16A34A',           // Crisp success green
  successDeep: '#047857',       // Deep emerald gradient stop / completed pill
  warning: '#D97706',           // Accessible amber
  warningSoft: '#92400E',       // Readable dark amber text on light amber fills
  info: '#0284C7',              // Accessible sky blue
  infoFill: '#0284C7',          // Solid info button background

  // Material 3 Switch tokens
  switchTrackOff: '#E6E0EC',
  switchOutline: '#79747E',
  switchThumbOff: '#79747E',
  switchThumbOn: '#FFFFFF',
  switchOnIcon: '#0B6FA4',
  switchOffIcon: '#E6E0EC',

  brandWhatsapp: '#16A34A',     // Accessible WhatsApp green on light surface
};

function buildColors(palette: Palette, mode: ThemeMode) {
  const isDark = mode === 'dark';

  return {
    ...palette,

    // Structural dividers, glass fills & modal backdrops derived from palette
    border: withAlpha(palette.textPrimary, isDark ? 0.08 : 0.10),
    borderSubtle: withAlpha(palette.textPrimary, isDark ? 0.06 : 0.07),
    borderStrong: withAlpha(palette.textPrimary, isDark ? 0.14 : 0.16),
    borderGlass: withAlpha(palette.textPrimary, isDark ? 0.22 : 0.12),
    borderFocus: withAlpha(palette.textPrimary, isDark ? 0.24 : 0.18),

    surfaceGlassSubtle: withAlpha(palette.textPrimary, isDark ? 0.04 : 0.03),
    surfaceGlass: withAlpha(palette.textPrimary, isDark ? 0.06 : 0.05),
    surfaceGlassStrong: withAlpha(palette.textPrimary, isDark ? 0.10 : 0.08),
    surfaceBorderRaised: isDark ? '#3F4252' : '#D4D6E2',

    overlay: withAlpha(palette.black, isDark ? 0.65 : 0.45),
    overlayStrong: withAlpha(palette.black, isDark ? 0.75 : 0.55),
    overlayHeavy: withAlpha(palette.overlayDeep, 0.94),
    scrimSoft: withAlpha(palette.black, isDark ? 0.25 : 0.18),

    navGlassIos: withAlpha(palette.navGlassIos, isDark ? 0.72 : 0.80),
    navGlassAndroid: withAlpha(palette.navGlassAndroid, isDark ? 0.84 : 0.92),

    // Soft semantic & brand tints
    primarySoft: withAlpha(palette.primary, isDark ? 0.15 : 0.12),
    primaryMuted: withAlpha(palette.primary, isDark ? 0.22 : 0.18),
    primaryBorder: withAlpha(palette.primary, isDark ? 0.35 : 0.30),
    primaryStrong: withAlpha(palette.primary, isDark ? 0.90 : 0.94),

    successSoft: withAlpha(palette.success, isDark ? 0.15 : 0.12),
    successBorder: withAlpha(palette.success, isDark ? 0.35 : 0.28),

    errorSoft: withAlpha(palette.error, isDark ? 0.15 : 0.10),
    errorBorder: withAlpha(palette.error, isDark ? 0.35 : 0.28),

    warningSoftBg: withAlpha(palette.warning, isDark ? 0.14 : 0.12),
    warningBorder: withAlpha(palette.warning, isDark ? 0.32 : 0.28),

    infoSoft: withAlpha(palette.info, isDark ? 0.15 : 0.11),
    infoBorder: withAlpha(palette.info, isDark ? 0.30 : 0.26),

    heartSoft: withAlpha(palette.heart, isDark ? 0.15 : 0.10),
    mintSoft: withAlpha(isDark ? '#D0F0E4' : palette.mint, isDark ? 0.12 : 0.12),
  };
}

function createThemeObject(mode: ThemeMode) {
  const palette = mode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

  return {
    mode,
    isDark: mode === 'dark',
    colors: buildColors(palette, mode),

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
        palette.primary,
        palette.mint,
        palette.pink,
        palette.info,
        palette.warning,
        '#FB7185',
        '#A78BFA',
        '#34D399',
      ],
      sync: [
        palette.primary,
        palette.cyan,
        palette.success,
        palette.lavender,
      ],
      // Authentic physical IISER Bhopal PVC ID card colors (exported SVG)
      idCard: {
        white: palette.surfaceLight,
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
  };
}

export const DarkTheme = createThemeObject('dark');
export const LightTheme = createThemeObject('light');

export type AppTheme = ReturnType<typeof createThemeObject>;

export function getTheme(mode: ThemeMode): AppTheme {
  return mode === 'light' ? LightTheme : DarkTheme;
}

// Backward-compatible default static theme (dark)
export const Theme: AppTheme = DarkTheme;
