import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const THEME_STORAGE_KEY = "dad_theme";

/**
 * User-selectable theme preference stored in localStorage.
 */
export type ThemePreference = "light" | "dark" | "system";

/**
 * Concrete visual theme currently applied to the document root.
 */
export type ResolvedTheme = "light" | "dark";

/**
 * Context value exposed by `ThemeProvider` and `useTheme`.
 */
export interface ThemeContextValue {
  /** Active user preference (`"light"`, `"dark"`, or `"system"`). */
  preference: ThemePreference;
  /** Effective theme applied right now (`"light"` or `"dark"`). */
  resolvedTheme: ResolvedTheme;
  /** Convenience boolean indicating dark mode is active. */
  isDark: boolean;
  /** Persists a new theme preference (`"light"`, `"dark"`, or `"system"`). */
  setPreference: (next: ThemePreference) => void;
  /** Toggles directly between `"light"` and `"dark"` based on the current resolved theme. */
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredPreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") {
      return raw;
    }
  } catch {
    // Ignore storage access restrictions cleanly.
  }
  return "system";
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
  }
  return "light";
}

function applyThemeToDocument(theme: ResolvedTheme): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

/**
 * Provides theme state (`light`, `dark`, `system`), synchronizes `<html class="dark">`,
 * and listens for OS colour-scheme changes when `"system"` is selected.
 *
 * @param props - Child React nodes wrapped by the theme provider.
 * @returns Context provider element.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);

  const resolvedTheme: ResolvedTheme = preference === "system" ? systemTheme : preference;

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    if (!media) {
      return;
    }
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? "dark" : "light");
    };
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", handleChange);
      return () => media.removeEventListener("change", handleChange);
    }
    media.addListener(handleChange);
    return () => media.removeListener(handleChange);
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions cleanly.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setPreference(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      isDark: resolvedTheme === "dark",
      setPreference,
      toggleTheme,
    }),
    [preference, resolvedTheme, setPreference, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Returns the active theme state and controls from the nearest `ThemeProvider`.
 * Falls back safely to light mode if invoked outside a provider.
 *
 * @returns Current theme preference, resolved theme, `isDark` flag, and setters.
 */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx) {
    return ctx;
  }
  return {
    preference: "light",
    resolvedTheme: "light",
    isDark: false,
    setPreference: () => {},
    toggleTheme: () => {},
  };
}
