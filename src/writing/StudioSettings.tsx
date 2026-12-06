import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import type { StudioPreferences } from "./studioPreferences";
import { studioSidebarShortcuts } from "./studioShortcuts";
import "./StudioSettings.css";

type Props = {
  preferences: StudioPreferences;
  onChange: (changes: Partial<StudioPreferences>) => void;
  preferenceError: string;
  storagePath: string;
  projectId: string;
  saveState: "saved" | "saving" | "error";
};

export function StudioSettings({ preferences, onChange, preferenceError, storagePath, projectId, saveState }: Props) {
  const [folderError, setFolderError] = useState("");
  const [opening, setOpening] = useState(false);
  const native = isTauri();
  const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
  const folderPath = `${storagePath.replace(/[\\/]$/, "")}${storagePath.includes("\\") ? "\\" : "/"}${projectId}`;
  const sidebarShortcuts = studioSidebarShortcuts();
  const modifier = mac ? "⌘" : "Ctrl";
  const shortcuts = [
    ["Toggle left sidebar", sidebarShortcuts.contents.label],
    ["Toggle right sidebar", sidebarShortcuts.inspector.label],
    ["Bold", `${modifier} + B`], ["Italic", `${modifier} + I`],
    ["Undo", `${modifier} + Z`], ["Redo", `${modifier} + Shift + Z`],
    ["Move section up / down", `${mac ? "Option (⌥)" : "Alt"} + ↑ / ↓`],
  ];
  function toggle(key: keyof StudioPreferences, label: string, description: string) {
    return <label className="studio-setting-toggle"><span><strong>{label}</strong><small>{description}</small></span>
      <input type="checkbox" role="switch" aria-label={label} checked={preferences[key]} onChange={(event) => onChange({ [key]: event.target.checked })} />
    </label>;
  }
  async function openFolder() {
    setOpening(true); setFolderError("");
    try { await revealItemInDir(await join(storagePath, projectId, "project.json")); }
    catch { setFolderError("Could not open the project folder. Please try again."); }
    finally { setOpening(false); }
  }
  return <>
    <header><small>WORKSPACE</small><strong>Studio settings</strong></header>
    <section className="studio-settings-group"><p>Preferences apply to all your writing projects on this device.</p>
      {preferenceError && <p role="alert">{preferenceError}</p>}
      <h3>Writing</h3>
      {toggle("spellcheck", "Spellcheck", "Underline possible spelling mistakes as you write.")}
      {toggle("smartQuotes", "Smart quotes", "Turn straight quotes into “curly quotes” as you type.")}
      {toggle("automaticDashes", "Automatic dashes", "Type two hyphens (--) to insert an em dash (—).")}
      <p>Quote and dash changes apply to new typing. Press Backspace immediately after a conversion to undo it.</p>
    </section>
    <section className="studio-settings-group"><h3>Workspace</h3>
      {toggle("rememberSidebars", "Remember sidebar visibility", "Keep your contents and inspector layout between visits.")}
      {toggle("reopenLastSection", "Reopen your last section", "Return to where you left off in each project.")}
      {toggle("showWordCounts", "Show word counts", "Display word counts in the contents and section heading.")}
    </section>
    <section className="studio-settings-group"><h3>Saving</h3>
      <div className="studio-save-status" role="status"><span className={`studio-save-dot ${saveState}`} />{saveState === "saving" ? "Saving locally…" : saveState === "error" ? "Could not save manuscript" : "All changes saved"}</div>
      <p>Autosave is always on.</p>
      <label className="studio-storage-location"><span>Project location</span><code>{native ? folderPath : "Stored in this browser"}</code></label>
      {native ? <button className="studio-folder-button" type="button" disabled={opening || !storagePath} onClick={() => void openFolder()}>{opening ? "Opening…" : "Open project folder"}</button> : <p>Open this project in the desktop app to access its folder.</p>}
      {folderError && <p role="alert">{folderError}</p>}
    </section>
    <section className="studio-settings-group"><h3>Keyboard shortcuts</h3>
      <dl className="studio-shortcuts">{shortcuts.map(([label, keys]) => <div key={label}><dt>{label}</dt><dd><kbd>{keys}</kbd></dd></div>)}</dl>
      <p>Sidebar shortcuts work throughout the studio, including while writing. Formatting shortcuts work in the manuscript. To reorder, focus a section in the contents sidebar.</p>
    </section>
  </>;
}
