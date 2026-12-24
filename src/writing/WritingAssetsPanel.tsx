import { useEffect, useMemo, useState } from "react";
import { ImageIcon } from "@phosphor-icons/react/dist/icons/Image";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { importWritingAssets, writingAssetDataUrl } from "../data/writingProjects";
import { WritingAsset, WritingProject, WritingSection } from "./types";
import "./WritingAssetsPanel.css";

type Filter = "all" | "used" | "unused";
type Props = {
  project: WritingProject;
  sections: WritingSection[];
  canInsert: boolean;
  onInsert: (asset: WritingAsset) => boolean;
  onChange: (changes: Partial<WritingProject>) => void;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function WritingAssetsPanel({ project, sections, onChange, canInsert, onInsert }: Props) {
  const assets = project.assets ?? [];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string>();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const manuscript = useMemo(() => JSON.stringify(sections.map((section) => section.content)), [sections]);

  const isUsed = (asset: WritingAsset) => project.coverAssetId === asset.id || manuscript.includes(asset.id) || manuscript.includes(asset.fileName);
  const usedCount = assets.filter(isUsed).length;
  const visible = assets.filter((asset) => {
    const matchesQuery = asset.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
    const used = isUsed(asset);
    return matchesQuery && (filter === "all" || (filter === "used" ? used : !used));
  });
  const selected = assets.find((asset) => asset.id === selectedId);

  useEffect(() => {
    let active = true;
    void Promise.all(assets.filter((asset) => !previews[asset.id]).map(async (asset) => [asset.id, await writingAssetDataUrl(project.id, asset)] as const))
      .then((entries) => { if (active && entries.length) setPreviews((current) => ({ ...current, ...Object.fromEntries(entries) })); })
      .catch(() => { if (active) setError("Some previews could not be opened."); });
    return () => { active = false; };
  }, [assets, previews, project.id]);

  async function addImages() {
    setError("");
    setImporting(true);
    try {
      const imported = await importWritingAssets(project.id);
      if (imported.length) {
        onChange({ assets: [...assets, ...imported] });
        setSelectedId(imported[0].id);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Images could not be added.");
    } finally {
      setImporting(false);
    }
  }

  return <div className="writing-assets-panel">
    <header><div><small>PROJECT ASSETS</small><strong>Images</strong></div><button onClick={() => void addImages()} aria-label="Add images" data-tooltip="Add images"><PlusIcon size={17} /></button></header>
    <div className="asset-tools">
      <label><MagnifyingGlassIcon size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search filenames" /></label>
      <div role="group" aria-label="Filter assets">{(["all", "used", "unused"] as Filter[]).map((value) => <button key={value} className={filter === value ? "selected" : ""} onClick={() => setFilter(value)}>{value}<span>{value === "all" ? assets.length : value === "used" ? usedCount : assets.length - usedCount}</span></button>)}</div>
    </div>
    {error && <p className="asset-error">{error}</p>}
    {assets.length === 0 ? <div className="assets-empty"><ImageIcon size={28} weight="light" /><strong>No images yet</strong><p>Keep maps, illustrations and cover art together with this manuscript.</p><button onClick={() => void addImages()}>{importing ? "Adding…" : "Add images"}</button></div> : visible.length === 0 ? <div className="assets-no-results"><strong>No matching images</strong><span>Try another filename or filter.</span></div> : <div className="asset-list">{visible.map((asset) => {
      const used = isUsed(asset);
      return <button key={asset.id} className={selectedId === asset.id ? "selected" : ""} onClick={() => setSelectedId(asset.id)}>
        <span className="asset-thumbnail">{previews[asset.id] ? <img src={previews[asset.id]} alt="" /> : <ImageIcon size={20} />}</span>
        <span className="asset-copy"><strong title={asset.name}>{asset.name}</strong><small>{formatBytes(asset.size)}</small></span>
        <i className={used ? "used" : ""}>{project.coverAssetId === asset.id ? "Cover" : used ? "Used" : "Unused"}</i>
      </button>;
    })}</div>}
    {selected && <footer><div><strong>{selected.name}</strong><small>{isUsed(selected) ? "Used in this book" : "Not used in the manuscript"}</small></div><div className="asset-actions"><button disabled={!canInsert} title={canInsert ? "Place this image at the cursor" : "Open a chapter or editable section first"} onClick={() => { setError(onInsert(selected) ? "" : "Place the cursor in the manuscript, then try inserting the image again."); }}>Insert into manuscript</button><button className={project.coverAssetId === selected.id ? "active" : ""} onClick={() => onChange({ coverAssetId: project.coverAssetId === selected.id ? undefined : selected.id })}>{project.coverAssetId === selected.id ? "Remove cover" : "Use as cover"}</button></div>{!canInsert && <small>Open a chapter or editable section to insert an image.</small>}</footer>}
  </div>;
}
