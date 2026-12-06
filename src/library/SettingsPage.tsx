import { DesktopIcon } from "@phosphor-icons/react/dist/icons/Desktop";
import { MoonStarsIcon } from "@phosphor-icons/react/dist/icons/MoonStars";
import { SunIcon } from "@phosphor-icons/react/dist/icons/Sun";
import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { ResolvedTheme, ThemePreference } from "../theme/useAppTheme";
import packageInfo from "../../package.json";
import { CHECK_FOR_UPDATES_EVENT } from "../updater/AppUpdater";
import "./SettingsPage.css";

const OPTIONS: Array<{ value: ThemePreference; title: string; description: string }> = [
  { value: "system", title: "System", description: "Follow your computer automatically." },
  { value: "light", title: "Light", description: "A warm, paper-like library." },
  { value: "dark", title: "Dark", description: "A quiet, low-contrast night library." },
];

type Props = { preference: ThemePreference; resolved: ResolvedTheme; onChange: (value: ThemePreference) => void };

export function SettingsPage({ preference, resolved, onChange }: Props) {
  const [version, setVersion] = useState(packageInfo.version);
  useEffect(() => { if (isTauri()) void getVersion().then(setVersion); }, []);

  return <section className="settings-page">
    <header><small>APPEARANCE</small><h2>Choose how Arrakis feels</h2><p>The reader keeps its own page colors. This setting controls the library, collections, calendar, highlights, writing desk, and writing studio.</p></header>
    <div className="theme-choice-grid">{OPTIONS.map((option) => <button key={option.value} className={preference === option.value ? "selected" : ""} onClick={() => onChange(option.value)} aria-pressed={preference === option.value}>
      <ThemePreview theme={option.value === "system" ? resolved : option.value} icon={option.value} />
      <span><strong>{option.title}</strong>{option.value === "system" && <em>Currently {resolved}</em>}<small>{option.description}</small></span>
      <i aria-hidden="true" />
    </button>)}</div>
    <div className="settings-note"><strong>Saved on this device</strong><p>Your appearance preference is applied immediately and remains here the next time you open Arrakis.</p></div>
    <section className="settings-updates"><div><small>SOFTWARE UPDATE</small><h2>Keep Arrakis current</h2><p>Arrakis checks quietly for new releases. You can also check whenever you like.</p></div><div><span>Version {version}</span><button onClick={() => window.dispatchEvent(new Event(CHECK_FOR_UPDATES_EVENT))}>Check for updates</button></div></section>
  </section>;
}

function ThemePreview({ theme, icon }: { theme: ResolvedTheme; icon: ThemePreference }) {
  const Icon = icon === "system" ? DesktopIcon : icon === "light" ? SunIcon : MoonStarsIcon;
  return <div className={`theme-preview theme-preview-${theme}`}><div className="theme-preview-sidebar"><i /><i /><i /></div><div className="theme-preview-main"><span /><b /><b /><b /></div><Icon size={15} weight="light" /></div>;
}
