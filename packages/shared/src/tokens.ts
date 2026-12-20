/**
 * Shared design tokens for ReviewLens web & mobile.
 * Palette: clean academic surface, deep indigo primary (#3730A3),
 * teal accent (#0D9488), amber warnings, red errors.
 */

export const brandColors = {
  indigo: {
    50: "#EEF2FF",
    100: "#E0E7FF",
    200: "#C7D2FE",
    500: "#4F46E5",
    600: "#4338CA",
    700: "#3730A3", // Primary
    800: "#312E81",
    900: "#1E1B4B",
  },
  teal: {
    50: "#F0FDFA",
    100: "#CCFBF1",
    500: "#14B8A6",
    600: "#0D9488", // Accent
    700: "#0F766E",
    800: "#115E59",
  },
  amber: {
    50: "#FFFBEB",
    100: "#FEF3C7",
    600: "#D97706",
    700: "#B45309",
    800: "#92400E",
  },
  red: {
    50: "#FEF2F2",
    100: "#FEE2E2",
    600: "#DC2626",
    700: "#B91C1C",
    800: "#991B1B",
  },
  emerald: {
    50: "#ECFDF5",
    100: "#D1FAE5",
    600: "#059669",
    700: "#047857",
    800: "#065F46",
  },
} as const;

export interface ThemePalette {
  background: string;
  surface: string;
  surfaceMuted: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  primary: string;
  primaryHover: string;
  primaryForeground: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  accentForeground: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  neutralSoft: string;
  neutralText: string;
}

export const lightPalette: ThemePalette = {
  background: "#F8F9FB",
  surface: "#FFFFFF",
  surfaceMuted: "#F1F4F9",
  surfaceElevated: "#FFFFFF",
  border: "#D5DBE6",
  borderStrong: "#94A3B8",
  text: "#111827",
  textMuted: "#475569",
  textSubtle: "#64748B",
  primary: "#3730A3",
  primaryHover: "#312E81",
  primaryForeground: "#FFFFFF",
  primarySoft: "#EEF2FF",
  accent: "#0D9488",
  accentSoft: "#CCFBF1",
  accentForeground: "#FFFFFF",
  warning: "#B45309",
  warningSoft: "#FEF3C7",
  danger: "#B91C1C",
  dangerSoft: "#FEE2E2",
  success: "#047857",
  successSoft: "#D1FAE5",
  neutralSoft: "#F1F5F9",
  neutralText: "#475569",
};

export const darkPalette: ThemePalette = {
  background: "#0B1020",
  surface: "#12182B",
  surfaceMuted: "#19223B",
  surfaceElevated: "#1F2A47",
  border: "#304063",
  borderStrong: "#5B6F99",
  text: "#F1F5F9",
  textMuted: "#CBD5E1",
  textSubtle: "#94A3B8",
  primary: "#818CF8",
  primaryHover: "#A5B4FC",
  primaryForeground: "#0F172A",
  primarySoft: "#1E1B4B",
  accent: "#2DD4BF",
  accentSoft: "#134E4A",
  accentForeground: "#042F2E",
  warning: "#FCD34D",
  warningSoft: "#451A03",
  danger: "#FCA5A5",
  dangerSoft: "#450A0A",
  success: "#6EE7B7",
  successSoft: "#064E3B",
  neutralSoft: "#1E293B",
  neutralText: "#CBD5E1",
};

export const matrixToneLabels = {
  strong: { label: "Strong evidence", short: "Strong", symbol: "✓" },
  limited: { label: "Limited evidence", short: "Limited", symbol: "◐" },
  weak: { label: "Missing or weak", short: "Weak", symbol: "!" },
  not_reported: { label: "Not reported", short: "N/R", symbol: "—" },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 48,
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 18,
  full: 9999,
} as const;

export const typography = {
  sans: "Inter",
  serif: "Source Serif 4",
  dyslexic: "Atkinson Hyperlegible, OpenDyslexic, Inter, sans-serif",
} as const;
