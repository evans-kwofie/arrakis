import { FormEvent, useEffect, useState } from "react";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { TextAlignCenterIcon } from "@phosphor-icons/react/dist/icons/TextAlignCenter";
import { TextAlignJustifyIcon } from "@phosphor-icons/react/dist/icons/TextAlignJustify";
import { TextAlignLeftIcon } from "@phosphor-icons/react/dist/icons/TextAlignLeft";
import { TextAlignRightIcon } from "@phosphor-icons/react/dist/icons/TextAlignRight";
import { XIcon } from "@phosphor-icons/react/dist/icons/X";
import { importWritingFonts } from "../data/writingProjects";
import { Select } from "../ui/Select";
import { WritingDesign, WritingFont, WritingProject, WritingSection, WritingSpacing, WritingTextAlignment, WritingTextStyle } from "./types";
import { projectDesign, sectionTextStyle, writingFontOptions } from "./writingDesign";
import "./WritingDesignPanel.css";
import "./WritingDesignPanelOverrides.css";

type Props = {
  project: WritingProject;
  section: WritingSection;
  onProjectChange: (changes: Partial<WritingProject>) => void;
  onSectionChange: (section: WritingSection) => void;
};

function NumericControl({ label, value, min, max, step = 0.1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  return <label className="design-number"><span>{label}</span><div><input type="number" value={value} min={min} max={max} step={step} onChange={(event) => onChange(Math.min(max, Math.max(min, Number(event.target.value))))} />{unit && <small>{unit}</small>}</div></label>;
}

function SpacingEditor({ value, onChange }: { value: WritingSpacing; onChange: (spacing: WritingSpacing) => void }) {
  return <div className="spacing-editor">{(["top", "right", "bottom", "left"] as const).map((side) => <NumericControl key={side} label={side} value={value[side]} min={-10} max={20} unit="em" onChange={(next) => onChange({ ...value, [side]: next })} />)}</div>;
}

function fontSelectOptions(fonts: WritingFont[]) {
  return [...writingFontOptions, ...fonts.map((font) => ({ value: `custom:${font.id}`, label: `${font.name} · Imported` }))];
}

export function WritingDesignPanel({ project, section, onProjectChange, onSectionChange }: Props) {
  const design = projectDesign(project);
  const resolved = sectionTextStyle(project, section);
  const [styleId, setStyleId] = useState(resolved.id);
  const [creating, setCreating] = useState(false);
  const [newStyleName, setNewStyleName] = useState("");
  const [newStyleDraft, setNewStyleDraft] = useState<WritingTextStyle>(resolved);
  const [importingFont, setImportingFont] = useState(false);
  const [fontError, setFontError] = useState<string>();
  const style = design.styles.find((item) => item.id === styleId) ?? resolved;

  useEffect(() => setStyleId(sectionTextStyle(project, section).id), [project.id, section.id, section.styleId]);

  function saveDesign(next: WritingDesign) { onProjectChange({ design: next }); }
  function updateStyle(changes: Partial<WritingTextStyle>) {
    saveDesign({ ...design, styles: design.styles.map((item) => item.id === style.id ? { ...item, ...changes } : item) });
  }
  function selectStyle(nextId: string) {
    setStyleId(nextId);
    onSectionChange({ ...section, styleId: nextId, updatedAt: Date.now() });
  }
  function createStyle(event: FormEvent) {
    event.preventDefault();
    const name = newStyleName.trim();
    if (!name) return;
    const nextStyle = { ...newStyleDraft, id: crypto.randomUUID(), name, parentId: undefined };
    saveDesign({ ...design, styles: [...design.styles, nextStyle] });
    setStyleId(nextStyle.id);
    onSectionChange({ ...section, styleId: nextStyle.id, updatedAt: Date.now() });
    setCreating(false);
    setNewStyleName("");
  }
  async function addFont(forDraft = false) {
    if (importingFont) return;
    setImportingFont(true);
    setFontError(undefined);
    try {
      const imported = await importWritingFonts(project.id);
      if (!imported.length) return;
      const changes = { fontFamily: "custom", fontAssetId: imported[0].id } as const;
      onProjectChange({
        fonts: [...(project.fonts ?? []), ...imported],
        ...(forDraft ? {} : { design: { ...design, styles: design.styles.map((item) => item.id === style.id ? { ...item, ...changes } : item) } }),
      });
      if (forDraft) setNewStyleDraft((current) => ({ ...current, ...changes }));
    } catch {
      setFontError("The font could not be imported. Try a TTF, OTF, WOFF, or WOFF2 file.");
    } finally { setImportingFont(false); }
  }

  return <div className="writing-design-panel">
    <header><div><small>BOOK DESIGN</small><strong>Typography & layout</strong></div></header>
    <section className="design-style-choice"><div><h3>Style used by this section</h3><button onClick={() => { setNewStyleName(""); setNewStyleDraft({ ...style, outerSpacing: { ...style.outerSpacing }, innerSpacing: { ...style.innerSpacing }, dropCap: { ...style.dropCap } }); setCreating(true); }}><PlusIcon size={13} /> New</button></div><Select ariaLabel="Style used by this section" value={style.id} onChange={selectStyle} options={design.styles.map((item) => ({ value: item.id, label: item.name }))} /><p>Editing “{style.name}”. Every change below saves automatically and updates all sections using this style.</p></section>
    <section><h3>Typeface</h3><FontFields value={style} fonts={project.fonts ?? []} onChange={updateStyle} onImport={() => void addFont()} importing={importingFont} error={fontError} /><div className="type-treatment" role="group" aria-label="Type treatment"><button className={style.italic ? "selected" : ""} onClick={() => updateStyle({ italic: !style.italic })} aria-label="Italic" data-tooltip="Italic"><i>I</i></button><button className={style.underline ? "selected" : ""} onClick={() => updateStyle({ underline: !style.underline })} aria-label="Underline" data-tooltip="Underline"><u>U</u></button><button className={style.strikethrough ? "selected" : ""} onClick={() => updateStyle({ strikethrough: !style.strikethrough })} aria-label="Strikethrough" data-tooltip="Strikethrough"><s>S</s></button><button className={style.textTransform === "uppercase" ? "selected" : ""} onClick={() => updateStyle({ textTransform: style.textTransform === "uppercase" ? "none" : "uppercase" })} aria-label="Uppercase" data-tooltip="Uppercase">TT</button><button className={style.textTransform === "small-caps" ? "selected" : ""} onClick={() => updateStyle({ textTransform: style.textTransform === "small-caps" ? "none" : "small-caps" })} aria-label="Small caps" data-tooltip="Small caps">Tt</button></div></section>
    <section><h3>Text flow</h3><div className="design-grid two"><NumericControl label="Line height" value={style.lineHeight} min={0.8} max={3} step={0.01} onChange={(lineHeight) => updateStyle({ lineHeight })} /><NumericControl label="Letter spacing" value={style.letterSpacing} min={-0.1} max={0.5} step={0.01} unit="em" onChange={(letterSpacing) => updateStyle({ letterSpacing })} /><NumericControl label="Paragraph gap" value={style.paragraphSpacing} min={0} max={6} step={0.05} unit="em" onChange={(paragraphSpacing) => updateStyle({ paragraphSpacing })} /><NumericControl label="First-line indent" value={style.firstLineIndent} min={0} max={8} unit="em" onChange={(firstLineIndent) => updateStyle({ firstLineIndent })} /></div><label className="design-check"><input type="checkbox" checked={style.flushFirstParagraph} onChange={(event) => updateStyle({ flushFirstParagraph: event.target.checked })} /> Flush the first paragraph</label><div className="alignment-control" role="group" aria-label="Text alignment">{(["left", "center", "right", "justify"] as WritingTextAlignment[]).map((alignment) => <button key={alignment} className={style.alignment === alignment ? "selected" : ""} onClick={() => updateStyle({ alignment })} aria-label={`${alignment[0].toUpperCase()}${alignment.slice(1)} align`} data-tooltip={`${alignment[0].toUpperCase()}${alignment.slice(1)} align`}>{alignment === "left" ? <TextAlignLeftIcon size={16} /> : alignment === "center" ? <TextAlignCenterIcon size={16} /> : alignment === "right" ? <TextAlignRightIcon size={16} /> : <TextAlignJustifyIcon size={16} />}</button>)}</div></section>
    <section><h3>Drop cap</h3><label className="design-check"><input type="checkbox" checked={style.dropCap.enabled} onChange={(event) => updateStyle({ dropCap: { ...style.dropCap, enabled: event.target.checked } })} /> Begin the first paragraph with a drop cap</label>{style.dropCap.enabled && <div className="design-grid two"><NumericControl label="Lines tall" value={style.dropCap.lines} min={2} max={7} step={1} onChange={(lines) => updateStyle({ dropCap: { ...style.dropCap, lines } })} /><NumericControl label="Letter" value={1} min={1} max={1} step={1} onChange={() => undefined} /></div>}</section>
    <details open><summary>Outer spacing</summary><SpacingEditor value={style.outerSpacing} onChange={(outerSpacing) => updateStyle({ outerSpacing })} /></details>
    <details><summary>Inner spacing</summary><SpacingEditor value={style.innerSpacing} onChange={(innerSpacing) => updateStyle({ innerSpacing })} /></details>
    <section><h3>Page</h3><NumericControl label="Text width" value={design.pageWidth} min={420} max={1200} step={10} unit="px" onChange={(pageWidth) => saveDesign({ ...design, pageWidth })} /><h4>Page padding</h4><div className="page-padding-grid">{(["top", "right", "bottom", "left"] as const).map((side) => <NumericControl key={side} label={side} value={design.pagePadding[side]} min={0} max={240} step={2} unit="px" onChange={(value) => saveDesign({ ...design, pagePadding: { ...design.pagePadding, [side]: value } })} />)}</div></section>
    {creating && <div className="new-style-shell" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreating(false); }}><form className="new-style-dialog" onSubmit={createStyle}><header><div><small>REUSABLE STYLE</small><h2>Create a text style</h2><p>Name it, then decide exactly how it should look.</p></div><button type="button" className="new-style-close" onClick={() => setCreating(false)} aria-label="Close style editor" data-tooltip="Close"><XIcon size={17} /></button></header><label><span>Style name</span><input autoFocus value={newStyleName} onChange={(event) => setNewStyleName(event.target.value)} placeholder="e.g. Dream sequence" /></label><StyleDraftFields value={newStyleDraft} fonts={project.fonts ?? []} onImport={() => void addFont(true)} importing={importingFont} error={fontError} onChange={(changes) => setNewStyleDraft((current) => ({ ...current, ...changes }))} /><footer><button type="button" onClick={() => setCreating(false)}>Cancel</button><button className="primary" type="submit">Create style</button></footer></form></div>}
  </div>;
}

function StyleDraftFields({ value, fonts, onChange, onImport, importing, error }: FontFieldsProps) {
  return <div className="new-style-config">
    <section><h3>Typeface</h3><FontFields value={value} fonts={fonts} onChange={onChange} onImport={onImport} importing={importing} error={error} /><div className="type-treatment" role="group" aria-label="Type treatment"><button type="button" className={value.italic ? "selected" : ""} onClick={() => onChange({ italic: !value.italic })} aria-label="Italic" data-tooltip="Italic"><i>I</i></button><button type="button" className={value.underline ? "selected" : ""} onClick={() => onChange({ underline: !value.underline })} aria-label="Underline" data-tooltip="Underline"><u>U</u></button><button type="button" className={value.strikethrough ? "selected" : ""} onClick={() => onChange({ strikethrough: !value.strikethrough })} aria-label="Strikethrough" data-tooltip="Strikethrough"><s>S</s></button><button type="button" className={value.textTransform === "uppercase" ? "selected" : ""} onClick={() => onChange({ textTransform: value.textTransform === "uppercase" ? "none" : "uppercase" })} aria-label="Uppercase" data-tooltip="Uppercase">TT</button><button type="button" className={value.textTransform === "small-caps" ? "selected" : ""} onClick={() => onChange({ textTransform: value.textTransform === "small-caps" ? "none" : "small-caps" })} aria-label="Small caps" data-tooltip="Small caps">Tt</button></div></section>
    <section><h3>Text flow</h3><div className="new-style-config-grid"><NumericControl label="Line height" value={value.lineHeight} min={0.8} max={3} step={0.01} onChange={(lineHeight) => onChange({ lineHeight })} /><NumericControl label="Letter spacing" value={value.letterSpacing} min={-0.1} max={0.5} step={0.01} unit="em" onChange={(letterSpacing) => onChange({ letterSpacing })} /><NumericControl label="Paragraph gap" value={value.paragraphSpacing} min={0} max={6} step={0.05} unit="em" onChange={(paragraphSpacing) => onChange({ paragraphSpacing })} /><NumericControl label="First-line indent" value={value.firstLineIndent} min={0} max={8} unit="em" onChange={(firstLineIndent) => onChange({ firstLineIndent })} /></div><label className="design-check"><input type="checkbox" checked={value.flushFirstParagraph} onChange={(event) => onChange({ flushFirstParagraph: event.target.checked })} /> Flush the first paragraph</label><div className="alignment-control" role="group" aria-label="Text alignment">{(["left", "center", "right", "justify"] as WritingTextAlignment[]).map((alignment) => <button type="button" key={alignment} className={value.alignment === alignment ? "selected" : ""} onClick={() => onChange({ alignment })} aria-label={`${alignment} align`} data-tooltip={`${alignment[0].toUpperCase()}${alignment.slice(1)} align`}>{alignment === "left" ? <TextAlignLeftIcon size={16} /> : alignment === "center" ? <TextAlignCenterIcon size={16} /> : alignment === "right" ? <TextAlignRightIcon size={16} /> : <TextAlignJustifyIcon size={16} />}</button>)}</div></section>
    <section><h3>Drop cap</h3><label className="design-check"><input type="checkbox" checked={value.dropCap.enabled} onChange={(event) => onChange({ dropCap: { ...value.dropCap, enabled: event.target.checked } })} /> Begin the first paragraph with a drop cap</label>{value.dropCap.enabled && <NumericControl label="Lines tall" value={value.dropCap.lines} min={2} max={7} step={1} onChange={(lines) => onChange({ dropCap: { ...value.dropCap, lines } })} />}</section>
    <section><h3>Outer spacing</h3><SpacingEditor value={value.outerSpacing} onChange={(outerSpacing) => onChange({ outerSpacing })} /></section>
    <section><h3>Inner spacing</h3><SpacingEditor value={value.innerSpacing} onChange={(innerSpacing) => onChange({ innerSpacing })} /></section>
  </div>;
}


type FontFieldsProps = {
  value: WritingTextStyle;
  fonts: WritingFont[];
  onChange: (changes: Partial<WritingTextStyle>) => void;
  onImport: () => void;
  importing: boolean;
  error?: string;
};

function FontFields({ value, fonts, onChange, onImport, importing, error }: FontFieldsProps) {
  const fontValue = value.fontFamily === "custom" && value.fontAssetId ? `custom:${value.fontAssetId}` : value.fontFamily;
  return <>
    <div className="design-field">
      <span>Font family</span>
      <Select ariaLabel="Font family" value={fontValue} options={fontSelectOptions(fonts)} onChange={(next) => onChange(
        next.startsWith("custom:")
          ? { fontFamily: "custom", fontAssetId: next.slice(7) }
          : { fontFamily: next as WritingTextStyle["fontFamily"], fontAssetId: undefined }
      )} />
    </div>
    <p className="design-font-help">System fonts vary by device. Import a font to keep it with this project.</p>
    <button type="button" className="import-font" disabled={importing} onClick={onImport}>{importing ? "Importing…" : "Import a font"}</button>
    {error && <p className="design-font-error" role="alert">{error}</p>}
    <div className="design-grid two">
      <NumericControl label="Font size" value={value.fontSize} min={8} max={96} step={1} unit="px" onChange={(fontSize) => onChange({ fontSize })} />
      <div className="design-field compact">
        <span>Weight</span>
        <Select ariaLabel="Font weight" value={String(value.fontWeight)} options={[300, 400, 500, 600, 700].map((weight) => ({ value: String(weight), label: String(weight) }))} onChange={(weight) => onChange({ fontWeight: Number(weight) })} />
      </div>
    </div>
  </>;
}
