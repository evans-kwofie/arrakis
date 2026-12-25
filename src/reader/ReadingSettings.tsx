import { useState } from "react";
import { FolderSimplePlusIcon } from "@phosphor-icons/react/dist/icons/FolderSimplePlus";
import { BookCollection, BookRecord } from "../types/book";
import { DropdownMenu } from "../ui/DropdownMenu";
import { FinishedBookAction } from "./FinishedBookAction";
import type { PageTurnSoundLevel } from "./pageTurnSound";
import { DEFAULT_SETTINGS, ReaderFont, ReaderFormat, ReaderSettingsState, ReaderTheme, readDefaultSettings, sameSettings, saveDefaultSettings } from "./readerSettings";

type Props = {
  open: boolean;
  format: ReaderFormat;
  book: BookRecord;
  collections: BookCollection[];
  settings: ReaderSettingsState;
  onChange: (settings: ReaderSettingsState) => void;
  onToggleCollection: (collectionId: string, bookId: string) => Promise<void>;
  onFinished: (finishedAt?: number) => Promise<void>;
  onReview: () => void;
  onSoundPreview: (level: PageTurnSoundLevel) => void;
  onClose: () => void;
};

const THEME_LABELS: Record<ReaderTheme, Record<ReaderFormat, string>> = {
  paper: { epub: "Paper", pdf: "Original" },
  sepia: { epub: "Sepia", pdf: "Sepia" },
  night: { epub: "Night", pdf: "Night" },
};

export function ReadingSettings({ open, format, book, collections, settings, onChange, onToggleCollection, onFinished, onReview, onSoundPreview, onClose }: Props) {
  const update = <K extends keyof ReaderSettingsState>(key: K, value: ReaderSettingsState[K]) => onChange({ ...settings, [key]: value });
  const [defaults, setDefaults] = useState<ReaderSettingsState>(readDefaultSettings);
  const hasCustomDefault = !sameSettings(defaults, DEFAULT_SETTINGS);
  const matchesDefault = sameSettings(settings, defaults, format);
  const pdf = format === "pdf";
  function saveDefaults(next?: ReaderSettingsState) {
    saveDefaultSettings(next);
    setDefaults(next ? { ...next } : DEFAULT_SETTINGS);
  }
  const membershipCount = collections.filter((collection) => collection.bookIds.includes(book.id)).length;
  return <aside className={`reader-panel reading-settings ${open ? "open" : ""}`} aria-label="Reading settings" inert={!open ? true : undefined}>
    <header><div><small>APPEARANCE</small><strong>Reading settings</strong></div><button onClick={onClose}>Done</button></header>
    {!pdf && <section><small>TYPEFACE</small><div className="settings-options">{(["literary", "modern", "classic"] as ReaderFont[]).map((font) => <button key={font} className={settings.font === font ? "selected" : ""} aria-pressed={settings.font === font} onClick={() => update("font", font)}>{font[0].toUpperCase() + font.slice(1)}</button>)}</div></section>}
    <section><small>{pdf ? "PAGE TONE" : "PAGE"}</small><div className="theme-options">{(["paper", "sepia", "night"] as ReaderTheme[]).map((theme) => <button key={theme} className={`${theme} ${settings.theme === theme ? "selected" : ""}`} aria-label={THEME_LABELS[theme][format]} aria-pressed={settings.theme === theme} title={THEME_LABELS[theme][format]} onClick={() => update("theme", theme)} />)}</div>{pdf && <p className="reading-settings-note">Tints the page itself. Night inverts it for dark reading, so photos look different.</p>}</section>
    <section><small>LAYOUT</small><div className="layout-options"><button className={settings.layout === "single" ? "selected" : ""} aria-pressed={settings.layout === "single"} onClick={() => update("layout", "single")}>Single</button><button className={settings.layout === "spread" ? "selected" : ""} aria-pressed={settings.layout === "spread"} onClick={() => update("layout", "spread")}>Spread</button></div>{pdf && settings.layout === "spread" && <p className="reading-settings-note">Two pages side by side, cover on its own. Narrow windows show one page.</p>}</section>
    <section><small>PAGE SOUND</small><div className="sound-options">{(["off", "soft", "full"] as PageTurnSoundLevel[]).map((sound) => <button key={sound} className={settings.pageTurnSound === sound ? "selected" : ""} aria-pressed={settings.pageTurnSound === sound} onClick={() => { update("pageTurnSound", sound); onSoundPreview(sound); }}>{sound[0].toUpperCase() + sound.slice(1)}</button>)}</div></section>
    {!pdf && <>
      <SettingRange label="TEXT SIZE" value={settings.fontSize} min={15} max={25} step={1} output={`${settings.fontSize}px`} onChange={(value) => update("fontSize", value)} />
      <SettingRange label="LINE HEIGHT" value={settings.lineHeight} min={1.4} max={2.05} step={0.05} output={settings.lineHeight.toFixed(2)} onChange={(value) => update("lineHeight", value)} />
      {settings.layout === "single" && <SettingRange label="PAGE WIDTH" value={settings.pageWidth} min={520} max={820} step={20} output={`${settings.pageWidth}px`} onChange={(value) => update("pageWidth", value)} />}
    </>}
    <section className="reader-library-section"><small>LIBRARY</small><FinishedBookAction finishedAt={book.finishedAt} rating={book.rating} onChange={onFinished} onReview={onReview} /><DropdownMenu className="reader-collection-menu" placement="top" label="Add to collection" detail={membershipCount ? `In ${membershipCount} ${membershipCount === 1 ? "collection" : "collections"}` : "Choose where this book belongs"} icon={<FolderSimplePlusIcon size={15} weight="light" />} items={collections.map((collection) => ({ id: collection.id, label: collection.name, color: collection.color, selected: collection.bookIds.includes(book.id) }))} emptyText="Create a collection from the library sidebar first." onSelect={(collectionId) => onToggleCollection(collectionId, book.id)} /></section>
    <footer className="reading-settings-defaults"><small>DEFAULT LOOK</small><p>{hasCustomDefault ? "Your saved look" : "Arrakis original"}{matchesDefault ? " · in use" : ""}</p><div><button type="button" disabled={matchesDefault} onClick={() => onChange({ ...defaults })}>Reset to default</button><button type="button" disabled={matchesDefault} onClick={() => saveDefaults(pdf ? { ...defaults, theme: settings.theme, layout: settings.layout, pageTurnSound: settings.pageTurnSound } : settings)}>Save as my default</button></div>{hasCustomDefault && <button type="button" className="reading-settings-original" onClick={() => { saveDefaults(undefined); onChange({ ...DEFAULT_SETTINGS }); }}>Go back to Arrakis original</button>}</footer>
  </aside>;
}

function SettingRange({ label, value, min, max, step, output, onChange }: { label: string; value: number; min: number; max: number; step: number; output: string; onChange: (value: number) => void }) {
  const percentage = ((value - min) / (max - min)) * 100;
  return <section className="setting-range"><div><small>{label}</small><output>{output}</output></div><input type="range" min={min} max={max} step={step} value={value} aria-label={label.toLowerCase()} style={{ "--range-progress": `${percentage}%` } as React.CSSProperties} onChange={(event) => onChange(Number(event.target.value))} /></section>;
}
