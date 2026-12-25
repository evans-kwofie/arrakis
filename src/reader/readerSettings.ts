import { useEffect, useState } from "react";
import type { PageTurnSoundLevel } from "./pageTurnSound";

export type ReaderTheme = "paper" | "sepia" | "night";
export type ReaderFont = "literary" | "modern" | "classic";
export type ReaderLayout = "single" | "spread";
export type ReaderFormat = "epub" | "pdf";
export type ReaderSettingsState = { theme: ReaderTheme; font: ReaderFont; fontSize: number; lineHeight: number; pageWidth: number; layout: ReaderLayout; pageTurnSound: PageTurnSoundLevel };

export const DEFAULT_SETTINGS: ReaderSettingsState = { theme: "paper", font: "literary", fontSize: 18, lineHeight: 1.72, pageWidth: 680, layout: "spread", pageTurnSound: "soft" };

const SETTINGS_KEY = "arrakis-reader-settings";
const DEFAULTS_KEY = "arrakis-reader-defaults";
const ALL_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof ReaderSettingsState)[];
// A PDF's text is fixed on the page, so only its tone, layout and sound can change.
// Both formats share one stored look; each compares only what it can show.
const PDF_KEYS: (keyof ReaderSettingsState)[] = ["theme", "layout", "pageTurnSound"];

export function settingKeys(format: ReaderFormat) {
  return format === "pdf" ? PDF_KEYS : ALL_KEYS;
}

export function sameSettings(a: ReaderSettingsState, b: ReaderSettingsState, format: ReaderFormat = "epub") {
  return settingKeys(format).every((key) => a[key] === b[key]);
}

function readStored<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; }
  catch { return fallback; }
}

// The reader's own defaults fill in any setting added after the user saved theirs.
export function readSettings(): ReaderSettingsState {
  return { ...DEFAULT_SETTINGS, ...readStored<Partial<ReaderSettingsState>>(SETTINGS_KEY, {}) };
}

export function readDefaultSettings(): ReaderSettingsState {
  return { ...DEFAULT_SETTINGS, ...readStored<Partial<ReaderSettingsState>>(DEFAULTS_KEY, {}) };
}

/** Saves the user's default look, or forgets it (back to the Arrakis original) when given nothing. */
export function saveDefaultSettings(next?: ReaderSettingsState) {
  try { if (next) localStorage.setItem(DEFAULTS_KEY, JSON.stringify(next)); else localStorage.removeItem(DEFAULTS_KEY); }
  catch { /* keep the in-memory default for this session */ }
}

/** The reader settings shared by every book, persisted as they change. */
export function useReaderSettings() {
  const [settings, setSettings] = useState<ReaderSettingsState>(readSettings);
  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* settings still apply for this session */ }
  }, [settings]);
  return [settings, setSettings] as const;
}
