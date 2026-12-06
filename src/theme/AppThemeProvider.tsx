import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { AppThemeContext, type ResolvedTheme, type ThemePreference } from "./useAppTheme";

const STORAGE_KEY = "arrakis-theme-preference";

function storedPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch { return "system"; }
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(storedPreference);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const resolved: ResolvedTheme = preference === "system" ? systemDark ? "dark" : "light" : preference;

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === STORAGE_KEY || event.key === null)) setPreferenceState(storedPreference());
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
  }, [resolved]);

  function setPreference(value: ThemePreference) {
    setPreferenceState(value);
    // Keep appearance usable for this session if browser storage is unavailable.
    try { localStorage.setItem(STORAGE_KEY, value); } catch { /* Session-only preference. */ }
  }

  return <AppThemeContext.Provider value={{ preference, resolved, setPreference }}>{children}</AppThemeContext.Provider>;
}
