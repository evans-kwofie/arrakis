import { useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { ExportIcon } from "@phosphor-icons/react/dist/icons/Export";
import { Button } from "../ui/Button";
import type { WritingProject, WritingSection } from "./types";
import { exportFormats, type ExportFormat } from "./export/manuscript";
import { saveExport } from "./export/saveExport";
import "./WritingExportPanel.css";

type Props = { project: WritingProject; sections: WritingSection[] };
export function WritingExportPanel({ project, sections }: Props) {
  const [format, setFormat] = useState<ExportFormat>("docx");
  const [presentation, setPresentation] = useState<"review" | "book">("review");
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [selectedIds, setSelectedIds] = useState(() => sections.map((section) => section.id));
  const [includeCover, setIncludeCover] = useState(false);
  const [includeContents, setIncludeContents] = useState(() => sections.some((section) => section.kind === "contents"));
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [savedPath, setSavedPath] = useState<string>();
  const ordered = [...sections].sort((a, b) => a.order - b.order);
  const chosen = ordered.filter((section) => (scope === "all" || selectedIds.includes(section.id)) && (includeContents || section.kind !== "contents"));
  const hasCover = project.assets?.some((asset) => asset.id === project.coverAssetId) ?? false;

  async function exportManuscript() {
    if (lock.current || !chosen.length) return;
    lock.current = true; setBusy(true); setError(""); setSavedPath(undefined); setStatus("Preparing your manuscript…");
    // Export the current editor state, including text whose autosave timer has not fired yet.
    const snapshot = structuredClone({ project, sections, options: { format, presentation, sectionIds: chosen.map((section) => section.id), includeCover: includeCover && hasCover, includeContents } });
    try {
      const { generateExport } = await import("./export/generateExport");
      const blob = await generateExport(snapshot.project, snapshot.sections, snapshot.options);
      setStatus(isTauri() ? "Choose where to save your file…" : "Preparing download…");
      const path = await saveExport(blob, snapshot.project.title, snapshot.options.format);
      if (path) { setSavedPath(path); setStatus(isTauri() ? "Your manuscript is ready to share." : "Your manuscript download is ready."); }
      else setStatus("Export cancelled.");
    } catch (reason) {
      setStatus(""); setError(reason instanceof Error ? reason.message : "Could not export your manuscript. Please try again.");
    } finally { lock.current = false; setBusy(false); }
  }
  async function showFile() {
    if (!savedPath) return;
    try { await revealItemInDir(savedPath); }
    catch { setError("Could not show the exported file. You can find it at the location below."); }
  }
  return <>
    <header><small>SHARE YOUR WORK</small><strong>Export manuscript</strong></header>
    <section className="writing-export-section">
      <h3>File format</h3>
      <fieldset className="export-formats" disabled={busy}><legend className="visually-hidden">File format</legend>
        {(Object.keys(exportFormats) as ExportFormat[]).map((value) => <label key={value} className={format === value ? "selected" : ""}>
          <input type="radio" name="export-format" value={value} checked={format === value} onChange={() => setFormat(value)} />
          <span><strong>{exportFormats[value].label} <small>.{value}</small></strong><span>{exportFormats[value].description}</span></span>
        </label>)}
      </fieldset>
    </section>
    <section className="writing-export-section"><h3>What to include</h3>
      <label><span>Sections</span><select aria-label="Sections to export" disabled={busy} value={scope} onChange={(event) => setScope(event.target.value as typeof scope)}><option value="all">Whole manuscript</option><option value="selected">Selected sections</option></select></label>
      {scope === "selected" && <div className="export-section-choices" role="group" aria-label="Choose sections to export">{ordered.map((section) => <label key={section.id}><input type="checkbox" checked={selectedIds.includes(section.id)} disabled={busy || (section.kind === "contents" && !includeContents)} onChange={(event) => setSelectedIds((ids) => event.target.checked ? [...ids, section.id] : ids.filter((id) => id !== section.id))} /><span>{section.title || "Untitled section"}<small>{section.kind.replace(/-/g, " ")}</small></span></label>)}</div>}
      <label className="export-checkbox"><input type="checkbox" disabled={busy || !hasCover} checked={includeCover && hasCover} onChange={(event) => setIncludeCover(event.target.checked)} /><span>Include cover image</span></label>
      {!hasCover && <p>Choose a cover in Images and assets to include it here.</p>}
      <label className="export-checkbox"><input type="checkbox" disabled={busy} checked={includeContents} onChange={(event) => setIncludeContents(event.target.checked)} /><span>Include a linked Contents page</span></label>
      <p>Contents uses your chosen entries and only links to exported sections.</p>
    </section>
    <section className="writing-export-section"><h3>Presentation</h3>
      <label><span>Style</span><select aria-label="Export presentation" disabled={busy} value={presentation} onChange={(event) => setPresentation(event.target.value as typeof presentation)}><option value="review">Review manuscript</option><option value="book">Book styling</option></select></label>
      <p>{presentation === "review" ? "A clean, double-spaced manuscript for feedback. Word and PDF use A4 pages with page numbers." : "Uses your text styling, paragraph spacing, and alignment. Pagination and some decorative details may differ from the studio."}</p>
      {format === "pdf" && <p>PDF embeds Roboto for consistent reading, or your imported font when using book styling.</p>}
      {format === "docx" && presentation === "book" && <p>Word may substitute fonts that are not installed on the recipient’s device.</p>}
      {format === "epub" && <p>EPUB reflows to fit the reader’s screen. Reader preferences can override book styling.</p>}
    </section>
    <section className="writing-export-section export-action">
      <p>{chosen.length} {chosen.length === 1 ? "section" : "sections"} selected · manuscript order</p>
      <Button variant="primary" disabled={busy || !chosen.length} onClick={() => void exportManuscript()}><ExportIcon size={16} />{busy ? "Exporting…" : `Export ${exportFormats[format].label}`}</Button>
      {!sections.length && <p>Add a section to export your manuscript.</p>}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {savedPath && <><code className="export-saved-path">{savedPath}</code>{isTauri() && <Button size="small" onClick={() => void showFile()}>Show exported file</Button>}</>}
    </section>
  </>;
}
