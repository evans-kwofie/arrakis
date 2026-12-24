import { writingAssetDataUrl } from "../../data/writingProjects";
import { contentsEntries } from "../tableOfContents";
import { sectionTextStyle, writingFontOptions } from "../writingDesign";
import type { WritingContent, WritingProject, WritingSection, WritingTextStyle } from "../types";

export type ExportFormat = "docx" | "pdf" | "epub";
export type ExportOptions = {
  format: ExportFormat;
  presentation: "review" | "book";
  sectionIds: string[];
  includeCover: boolean;
  includeContents: boolean;
};
export type ExportRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; code?: boolean; href?: string };
export type ExportBlock = {
  kind: "paragraph" | "heading" | "quote" | "code" | "rule" | "image";
  assetId?: string;
  alt?: string;
  runs: ExportRun[];
  level?: number;
  list?: { ordered: boolean; depth: number; index: number; group: string; start: number };
};
export type ExportImage = { dataUrl: string; bytes: Uint8Array; width: number; height: number };
export type ExportSection = { section: WritingSection; anchor: string; heading: boolean; blocks: ExportBlock[]; style: WritingTextStyle };
export type ExportManuscript = {
  project: WritingProject;
  options: ExportOptions;
  sections: ExportSection[];
  entries: ExportSection[];
  cover?: ExportImage;
  images: Map<string, ExportImage>;
};

export const exportFormats = {
  docx: { label: "Word", extension: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", description: "For comments and tracked changes in Word." },
  pdf: { label: "PDF", extension: "pdf", mime: "application/pdf", description: "For reading, printing, and annotation." },
  epub: { label: "EPUB", extension: "epub", mime: "application/epub+zip", description: "For e-readers and reading apps." },
} as const;

export function exportFileName(title: string, format: ExportFormat) {
  const base = title.normalize("NFC").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/[. ]+$/g, "").trim().slice(0, 100) || "Manuscript";
  return `${base}.${format}`;
}

export function safeLink(value: unknown) {
  if (typeof value !== "string") return undefined;
  try { const url = new URL(value); return ["https:", "http:", "mailto:"].includes(url.protocol) ? url.href : undefined; }
  catch { return undefined; }
}

function inline(node: WritingContent): ExportRun[] {
  if (node.type === "hardBreak") return [{ text: "\n" }];
  if (node.type === "text") {
    const has = (name: string) => node.marks?.some((mark) => mark.type === name);
    return [{ text: node.text ?? "", bold: has("bold"), italic: has("italic"), underline: has("underline"), strike: has("strike"), code: has("code"), href: safeLink(node.marks?.find((mark) => mark.type === "link")?.attrs?.href) }];
  }
  return (node.content ?? []).flatMap(inline);
}

export function exportBlocks(content: WritingContent): ExportBlock[] {
  let group = 0;
  function visit(node: WritingContent, depth = 0, quote = false): ExportBlock[] {
    if (node.type === "table") throw new Error("Export does not yet support tables. Your manuscript has not been changed.");
    if (node.type === "image") {
      if (typeof node.attrs?.assetId !== "string" || !node.attrs.assetId) throw new Error("An image in the manuscript is missing its project asset. Add it again before exporting.");
      return [{ kind: "image", runs: [], assetId: node.attrs.assetId, alt: String(node.attrs.alt ?? "") }];
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      const ordered = node.type === "orderedList";
      const start = Math.max(1, Number(node.attrs?.start) || 1);
      const id = `list-${group++}`;
      return (node.content ?? []).flatMap((item, index) => {
        const blocks = (item.content ?? []).flatMap((child) => visit(child, depth + 1, quote));
        if (blocks[0] && !blocks[0].list) blocks[0].list = { ordered, depth, index: start + index, group: id, start };
        return blocks;
      });
    }
    if (node.type === "blockquote") return (node.content ?? []).flatMap((child) => visit(child, depth, true));
    if (["paragraph", "heading", "codeBlock"].includes(node.type)) {
      return [{ kind: node.type === "heading" ? "heading" : node.type === "codeBlock" ? "code" : quote ? "quote" : "paragraph", runs: inline(node), level: node.type === "heading" ? Math.min(6, Math.max(1, Number(node.attrs?.level) || 2)) : undefined }];
    }
    if (node.type === "horizontalRule") return [{ kind: "rule", runs: [] }];
    if (node.type === "text") return [{ kind: quote ? "quote" : "paragraph", runs: inline(node) }];
    return (node.content ?? []).flatMap((child) => visit(child, depth, quote));
  }
  return visit(content);
}

export function exportFontName(style: WritingTextStyle, project: WritingProject) {
  return style.fontFamily === "custom"
    ? project.fonts?.find((font) => font.id === style.fontAssetId)?.name ?? "Georgia"
    : writingFontOptions.find((font) => font.value === style.fontFamily)?.label ?? "Georgia";
}

async function assetImage(project: WritingProject, assetId: string | undefined): Promise<ExportImage> {
  const asset = project.assets?.find((item) => item.id === assetId);
  if (!asset) throw new Error("An image used in this export is missing. Add it again from Images and assets.");
  const url = await writingAssetDataUrl(project.id, asset);
  const image = new Image();
  image.src = url;
  try { await image.decode(); }
  catch { throw new Error(`Could not open the image “${asset.name}” for export. Add it again from Images and assets.`); }
  const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare the image.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
  return { dataUrl, bytes, width: canvas.width, height: canvas.height };
}

export async function prepareManuscript(project: WritingProject, allSections: WritingSection[], options: ExportOptions): Promise<ExportManuscript> {
  const ids = new Set(options.sectionIds);
  const selected = allSections.filter((section) => ids.has(section.id) && (options.includeContents || section.kind !== "contents")).sort((a, b) => a.order - b.order);
  if (!selected.length) throw new Error("Choose at least one section to export.");
  if (options.includeContents && !selected.some((section) => section.kind === "contents")) {
    const contents: WritingSection = { id: "export-contents", projectId: project.id, title: "Contents", kind: "contents", order: 0, status: "complete", createdAt: 0, updatedAt: 0, content: { type: "doc", content: [] } };
    const firstBody = selected.findIndex((section) => ["part", "chapter", "scene", "section", "poem", "introduction"].includes(section.kind));
    selected.splice(firstBody < 0 ? selected.length : firstBody, 0, contents);
  }
  const frontMatter = new Set(["title-page", "half-title", "copyright", "dedication", "epigraph"]);
  const sections = selected.map((section, index) => ({ section, anchor: `section_${index + 1}`, heading: !frontMatter.has(section.kind), blocks: exportBlocks(section.content), style: sectionTextStyle(project, section) }));
  const included = new Set(contentsEntries(selected).map((section) => section.id));
  const imageIds = new Set(sections.filter(({ section }) => section.kind !== "contents").flatMap(({ blocks }) => blocks.filter((block) => block.kind === "image").map((block) => block.assetId!)));
  const images = new Map<string, ExportImage>();
  // Decode sequentially to avoid holding several full-resolution canvases at once.
  for (const id of imageIds) images.set(id, await assetImage(project, id));
  const cover = options.includeCover ? images.get(project.coverAssetId ?? "") ?? await assetImage(project, project.coverAssetId) : undefined;
  return { project, options, sections, images, entries: sections.filter(({ section }) => included.has(section.id)), cover };
}

export function displayText(text: string, style: WritingTextStyle, review: boolean) {
  return !review && style.textTransform === "uppercase" ? text.toLocaleUpperCase() : text;
}
