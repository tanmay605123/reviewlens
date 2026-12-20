import {
  darkPalette,
  lightPalette,
  type ExplainMode,
  type LanguageCode,
  type ThemePalette,
  type ThemePreference,
} from "@reviewlens/shared";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";

interface MobileThemeContextValue {
  themePref: ThemePreference;
  setThemePref: (pref: ThemePreference) => void;
  isDark: boolean;
  palette: ThemePalette;
  explainMode: ExplainMode;
  setExplainMode: (mode: ExplainMode) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
}

const MobileThemeContext = createContext<MobileThemeContextValue | null>(null);

export function MobileThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [explainMode, setExplainMode] = useState<ExplainMode>("standard");
  const [language, setLanguage] = useState<LanguageCode>("en");

  const isDark = themePref === "system" ? systemScheme === "dark" : themePref === "dark";
  const palette = isDark ? darkPalette : lightPalette;

  const value = useMemo<MobileThemeContextValue>(
    () => ({
      themePref,
      setThemePref,
      isDark,
      palette,
      explainMode,
      setExplainMode,
      language,
      setLanguage,
    }),
    [themePref, isDark, palette, explainMode, language]
  );

  return <MobileThemeContext.Provider value={value}>{children}</MobileThemeContext.Provider>;
}

export function useMobileTheme(): MobileThemeContextValue {
  const ctx = useContext(MobileThemeContext);
  if (!ctx) throw new Error("useMobileTheme must be used inside MobileThemeProvider");
  return ctx;
}
