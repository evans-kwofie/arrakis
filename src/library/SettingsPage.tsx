import { DesktopIcon } from "@phosphor-icons/react/dist/icons/Desktop";
import { MoonStarsIcon } from "@phosphor-icons/react/dist/icons/MoonStars";
import { SunIcon } from "@phosphor-icons/react/dist/icons/Sun";
import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { ResolvedTheme, ThemePreference } from "../theme/useAppTheme";
import { Button } from "../ui/Button";
import packageInfo from "../../package.json";
import { CHECK_FOR_UPDATES_EVENT } from "../updater/AppUpdater";
import "./SettingsPage.css";

const OPTIONS: Array<{ value: ThemePreference; title: string }> = [
  { value: "light", title: "Light" },
  { value: "system", title: "System" },
  { value: "dark", title: "Dark" },
];

type Props = { preference: ThemePreference; resolved: ResolvedTheme; onChange: (value: ThemePreference) => void };

export function SettingsPage({ preference, resolved, onChange }: Props) {
  const [version, setVersion] = useState(packageInfo.version);
  useEffect(() => { if (isTauri()) void getVersion().then(setVersion); }, []);

  return <section className="settings-page">
    <section className="settings-section" aria-labelledby="appearance-title">
      <header><h2 id="appearance-title">Appearance</h2><p>A comfortable space for your books and writing.</p></header>
      <div className="settings-group">
        <div className="settings-theme"><h3>Theme</h3>
          <div className="theme-choice-grid" role="group" aria-label="Application theme">{OPTIONS.map((option) => <button key={option.value} className={preference === option.value ? "selected" : ""} onClick={() => onChange(option.value)} aria-label={option.title} aria-pressed={preference === option.value}>
            <ThemePreview theme={option.value} />
            <span><i aria-hidden="true" /><strong>{option.title}</strong></span>
          </button>)}</div>
        </div>
        <div className="settings-row"><div><h3>Application appearance</h3><p>{preference === "system" ? "Follows your computer's light or dark appearance." : "Used throughout your library and Writing Studio."}</p></div><span className="settings-value">{resolved === "light" ? "Light" : "Dark"}</span></div>
        <div className="settings-row"><div><h3>Reading pages</h3><p>Set page color, font, and layout from Appearance while reading a book.</p></div></div>
      </div>
      <p className="settings-footnote">Appearance changes are saved automatically on this device.</p>
    </section>
    <section className="settings-section" aria-labelledby="updates-title">
      <header><h2 id="updates-title">Software updates</h2></header>
      <div className="settings-group"><div className="settings-row"><div><h3>Arrakis <span className="settings-version">{version}</span></h3><p>Arrakis checks for new releases automatically.</p></div><Button variant="secondary" onClick={() => window.dispatchEvent(new Event(CHECK_FOR_UPDATES_EVENT))}>Check for updates</Button></div></div>
    </section>
  </section>;
}

function ThemePreview({ theme }: { theme: ThemePreference }) {
  const Icon = theme === "system" ? DesktopIcon : theme === "light" ? SunIcon : MoonStarsIcon;
  return <div className={`theme-preview theme-preview-${theme}`} aria-hidden="true"><div className="theme-preview-window"><div className="theme-preview-sidebar"><span /><i /><i /><i /></div><div className="theme-preview-main"><span /><div><b /><b /><b /></div><i /></div></div><Icon size={16} /></div>;
}
