import { useEffect } from "react";
import { writingFontDataUrl } from "../data/writingProjects";
import { WritingProject } from "./types";

export function WritingFontLoader({ project }: { project: WritingProject }) {
  useEffect(() => {
    let active = true;
    const element = document.createElement("style");
    element.dataset.arrakisWritingFonts = project.id;
    document.head.appendChild(element);
    void Promise.all((project.fonts ?? []).map(async (font) => {
      const source = await writingFontDataUrl(project.id, font);
      return `@font-face{font-family:"ArrakisFont-${font.id}";src:url("${source}");font-style:normal;font-weight:100 900;font-display:swap;}`;
    })).then((rules) => { if (active) element.textContent = rules.join("\n"); }).catch(() => undefined);
    return () => { active = false; element.remove(); };
  }, [project.fonts, project.id]);
  return null;
}
