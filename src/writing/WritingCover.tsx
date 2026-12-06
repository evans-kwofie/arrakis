import { useEffect, useState } from "react";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/icons/BookOpenText";
import { writingAssetDataUrl } from "../data/writingProjects";
import { WritingProject } from "./types";

const coverCache = new Map<string, string>();

export function WritingCover({ project, className, iconSize = 19 }: { project: WritingProject; className: string; iconSize?: number }) {
  const cover = project.assets?.find((asset) => asset.id === project.coverAssetId);
  const key = cover ? `${project.id}:${cover.id}` : "";
  const [source, setSource] = useState(key ? coverCache.get(key) ?? "" : "");

  useEffect(() => {
    let active = true;
    if (!cover || !key) { setSource(""); return; }
    const cached = coverCache.get(key);
    if (cached) { setSource(cached); return; }
    void writingAssetDataUrl(project.id, cover).then((url) => {
      if (!active) return;
      coverCache.set(key, url);
      setSource(url);
    }).catch(() => { if (active) setSource(""); });
    return () => { active = false; };
  }, [cover, key, project.id]);

  return <span className={`${className} ${source ? "has-cover" : ""}`}>{source ? <img src={source} alt={`${project.title} cover`} /> : <BookOpenTextIcon size={iconSize} weight="light" />}</span>;
}
