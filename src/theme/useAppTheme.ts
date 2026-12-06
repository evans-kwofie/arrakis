import { createContext, useContext } from "react";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export type AppTheme = {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (value: ThemePreference) => void;
};

export const AppThemeContext = createContext<AppTheme | undefined>(undefined);

export function useAppTheme() {
  const theme = useContext(AppThemeContext);
  if (!theme) throw new Error("useAppTheme requires AppThemeProvider");
  return theme;
}
