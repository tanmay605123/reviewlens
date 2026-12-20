"use client";

import type {
  CitationStyle,
  ExplainMode,
  LanguageCode,
  Passage,
  ThemePreference,
} from "@reviewlens/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface InspectorTarget {
  title: string;
  subtitle?: string;
  passages: Passage[];
  note?: string;
  warning?: string;
  explanations?: {
    simple: string;
    standard: string;
    expert: string;
    hindi: string;
  };
}

interface PrefsContextValue {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  highContrast: boolean;
  setHighContrast: (enabled: boolean) => void;
  dyslexicFont: boolean;
  setDyslexicFont: (enabled: boolean) => void;
  explainMode: ExplainMode;
  setExplainMode: (mode: ExplainMode) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  citationStyle: CitationStyle;
  setCitationStyle: (style: CitationStyle) => void;
  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  inspectorTarget: InspectorTarget | null;
  openInspector: (target: InspectorTarget) => void;
  advancedOpen: boolean;
  setAdvancedOpen: (open: boolean) => void;
}

const PrefsContext = createContext<PrefsContextValue | null>(null);

function applyThemeMeta(theme: ThemePreference) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", theme === "system" ? "light dark" : theme);
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>("system");
  const [highContrast, setHighContrastState] = useState(false);
  const [dyslexicFont, setDyslexicFontState] = useState(false);
  const [explainMode, setExplainMode] = useState<ExplainMode>("standard");
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [citationStyle, setCitationStyle] = useState<CitationStyle>("APA");
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTarget, setInspectorTarget] = useState<InspectorTarget | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Hydrate persisted accessibility and theme settings after mount without hydration mismatch
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedTheme = localStorage.getItem("color-scheme");
        if (savedTheme === "light" || savedTheme === "dark") {
          setThemeState(savedTheme);
          applyThemeMeta(savedTheme);
        }
        if (localStorage.getItem("rl-contrast") === "high") {
          setHighContrastState(true);
          document.documentElement.dataset.contrast = "high";
        }
        if (localStorage.getItem("rl-dyslexic") === "true") {
          setDyslexicFontState(true);
          document.documentElement.dataset.dyslexic = "true";
        }
        const savedLang = localStorage.getItem("rl-lang");
        if (savedLang === "en" || savedLang === "hi") {
          setLanguage(savedLang);
        }
        const savedExplain = localStorage.getItem("rl-explain");
        if (savedExplain === "simple" || savedExplain === "standard" || savedExplain === "expert") {
          setExplainMode(savedExplain);
        }
        const savedStyle = localStorage.getItem("rl-citation");
        if (
          savedStyle === "APA" ||
          savedStyle === "IEEE" ||
          savedStyle === "MLA" ||
          savedStyle === "Harvard" ||
          savedStyle === "Chicago"
        ) {
          setCitationStyle(savedStyle);
        }
      } catch {
        // Ignore storage access errors in private browsing
      }
    });

    const handleStorage = (event: StorageEvent) => {
      if (event.key === "color-scheme") {
        const next: ThemePreference =
          event.newValue === "light" || event.newValue === "dark" ? event.newValue : "system";
        setThemeState(next);
        applyThemeMeta(next);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    applyThemeMeta(next);
    try {
      if (next === "system") {
        localStorage.removeItem("color-scheme");
      } else {
        localStorage.setItem("color-scheme", next);
      }
    } catch {
      // Ignore storage failure
    }
  }, []);

  const setHighContrast = useCallback((enabled: boolean) => {
    setHighContrastState(enabled);
    if (enabled) {
      document.documentElement.dataset.contrast = "high";
    } else {
      delete document.documentElement.dataset.contrast;
    }
    try {
      localStorage.setItem("rl-contrast", enabled ? "high" : "normal");
    } catch {
      // Ignore storage failure
    }
  }, []);

  const setDyslexicFont = useCallback((enabled: boolean) => {
    setDyslexicFontState(enabled);
    if (enabled) {
      document.documentElement.dataset.dyslexic = "true";
    } else {
      delete document.documentElement.dataset.dyslexic;
    }
    try {
      localStorage.setItem("rl-dyslexic", enabled ? "true" : "false");
    } catch {
      // Ignore storage failure
    }
  }, []);

  const handleSetLanguage = useCallback((lang: LanguageCode) => {
    setLanguage(lang);
    try {
      localStorage.setItem("rl-lang", lang);
    } catch {
      // Ignore storage failure
    }
  }, []);

  const handleSetExplainMode = useCallback((mode: ExplainMode) => {
    setExplainMode(mode);
    try {
      localStorage.setItem("rl-explain", mode);
    } catch {
      // Ignore storage failure
    }
  }, []);

  const handleSetCitationStyle = useCallback((style: CitationStyle) => {
    setCitationStyle(style);
    try {
      localStorage.setItem("rl-citation", style);
    } catch {
      // Ignore storage failure
    }
  }, []);

  const openInspector = useCallback((target: InspectorTarget) => {
    setInspectorTarget(target);
    setInspectorOpen(true);
  }, []);

  const value = useMemo<PrefsContextValue>(
    () => ({
      theme,
      setTheme,
      highContrast,
      setHighContrast,
      dyslexicFont,
      setDyslexicFont,
      explainMode,
      setExplainMode: handleSetExplainMode,
      language,
      setLanguage: handleSetLanguage,
      citationStyle,
      setCitationStyle: handleSetCitationStyle,
      inspectorOpen,
      setInspectorOpen,
      inspectorTarget,
      openInspector,
      advancedOpen,
      setAdvancedOpen,
    }),
    [
      theme,
      setTheme,
      highContrast,
      setHighContrast,
      dyslexicFont,
      setDyslexicFont,
      explainMode,
      handleSetExplainMode,
      language,
      handleSetLanguage,
      citationStyle,
      handleSetCitationStyle,
      inspectorOpen,
      inspectorTarget,
      openInspector,
      advancedOpen,
    ]
  );

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): PrefsContextValue {
  const ctx = useContext(PrefsContext);
  if (!ctx) {
    throw new Error("usePrefs must be used inside PrefsProvider");
  }
  return ctx;
}
