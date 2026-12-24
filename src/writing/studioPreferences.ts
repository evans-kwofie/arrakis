export type StudioPreferences = {
  spellcheck: boolean;
  smartQuotes: boolean;
  automaticDashes: boolean;
  rememberSidebars: boolean;
  reopenLastSection: boolean;
  showWordCounts: boolean;
  binderOpen: boolean;
  inspectorOpen: boolean;
};

const KEY = "arrakis-studio-preferences";
const LAST_SECTIONS = "arrakis-studio-last-sections";
const defaults: StudioPreferences = {
  spellcheck: true, smartQuotes: false, automaticDashes: false,
  rememberSidebars: true, reopenLastSection: true, showWordCounts: true,
  binderOpen: true, inspectorOpen: true,
};

export function readStudioPreferences(): StudioPreferences {
  const result = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const key of Object.keys(defaults) as (keyof StudioPreferences)[]) {
      if (typeof saved?.[key] === "boolean") result[key] = saved[key];
    }
  } catch { /* Use defaults for unavailable or malformed storage. */ }
  return result;
}

export function saveStudioPreferences(preferences: StudioPreferences) {
  localStorage.setItem(KEY, JSON.stringify(preferences));
}

function lastSections(): Record<string, string> {
  try {
    const value = JSON.parse(localStorage.getItem(LAST_SECTIONS) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

export function lastStudioSection(projectId: string) {
  return lastSections()[projectId];
}

export function rememberStudioSection(projectId: string, sectionId: string) {
  localStorage.setItem(LAST_SECTIONS, JSON.stringify({ ...lastSections(), [projectId]: sectionId }));
}

export function forgetStudioSection(projectId: string) {
  const saved = lastSections();
  delete saved[projectId];
  localStorage.setItem(LAST_SECTIONS, JSON.stringify(saved));
}
