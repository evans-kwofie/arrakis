import pdfMake from "pdfmake/build/pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";
import type { Content, ContentText, Style, TDocumentDefinitions } from "pdfmake/interfaces";
import { writingFontDataUrl } from "../../data/writingProjects";
import { displayText, type ExportManuscript, type ExportSection } from "./manuscript";

export async function pdfExport(manuscript: ExportManuscript): Promise<Blob> {
  const { project, options, sections, entries, cover } = manuscript;
  const review = options.presentation === "review";
  pdfMake.addVirtualFileSystem(pdfFonts);
  const fonts = new Map<string, string>();
  if (!review) {
    for (const asset of (project.fonts ?? []).filter((font) => sections.some(({ style }) => style.fontFamily === "custom" && style.fontAssetId === font.id))) {
      const url = await writingFontDataUrl(project.id, asset);
      const data = url.split(",")[1];
      if (!data) throw new Error(`Could not load the font “${asset.name}” for export.`);
      const family = `Arrakis_${asset.id}`;
      const name = `arrakis-${asset.id}.${asset.fileName.split(".").pop()}`;
      pdfMake.addVirtualFileSystem({ [name]: data });
      pdfMake.addFonts({ [family]: { normal: name, bold: name, italics: name, bolditalics: name } });
      fonts.set(asset.id, family);
    }
  }
  const sectionFont = (item: ExportSection) => !review && item.style.fontFamily === "custom" ? fonts.get(item.style.fontAssetId ?? "") ?? "Roboto" : "Roboto";
  const content: Content[] = [];
  if (cover) content.push({ image: cover.dataUrl, fit: [451, 660], alignment: "center" });
  sections.forEach((item, sectionIndex) => {
    const { section, anchor, heading, style } = item;
    const fontSize = review ? 12 : style.fontSize * .75;
    content.push({ text: heading ? displayText(section.title || "Untitled section", style, review) : " ", id: anchor, font: sectionFont(item), fontSize: heading ? fontSize * 1.5 : 1, bold: true, margin: [0, 0, 0, heading ? 18 : 0], pageBreak: sectionIndex || cover ? "before" : undefined });
    if (section.kind === "contents") {
      entries.forEach((entry) => content.push({ columns: [
        { text: entry.section.title || "Untitled section", linkToDestination: entry.anchor, width: "*" },
        { pageReference: entry.anchor, alignment: "right", width: 40 },
      ], margin: [0, 0, 0, 12], fontSize }));
      return;
    }
    let firstParagraph = true;
    for (const block of item.blocks) {
      if (block.kind === "image") {
        const image = manuscript.images.get(block.assetId!)!;
        content.push({ image: image.dataUrl, fit: [Math.min(451, image.width * .75), Math.min(660, image.height * .75)], alignment: "center", margin: [0, 12, 0, 12] });
        continue;
      }
      if (block.kind === "rule") { content.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: 451, y2: 0, lineWidth: .5, lineColor: "#999999" }], margin: [0, 8, 0, 12] }); continue; }
      const text: ContentText[] = block.runs.map((run) => ({
        text: displayText(run.text, style, review),
        bold: run.bold || (!review && style.fontWeight >= 600),
        italics: run.italic || block.kind === "quote" || (!review && style.italic),
        decoration: [run.underline || (!review && style.underline) ? "underline" : undefined, run.strike || (!review && style.strikethrough) ? "lineThrough" : undefined].filter(Boolean) as Style["decoration"],
        link: run.href,
        background: run.code ? "#f1f1f1" : undefined,
      }));
      const list = block.list;
      if (list) text.unshift({ text: `${list.ordered ? `${list.index}.` : "•"}  ` });
      if (!text.length) text.push({ text: " " });
      const indent = !review && block.kind === "paragraph" && !list && !(firstParagraph && style.flushFirstParagraph) ? style.firstLineIndent * fontSize : 0;
      if (block.kind === "paragraph") firstParagraph = false;
      content.push({
        text, font: sectionFont(item), fontSize: block.kind === "heading" ? fontSize * (1.5 - .08 * (block.level ?? 2)) : fontSize,
        bold: block.kind === "heading" || (!review && style.fontWeight >= 600),
        alignment: review ? "left" : style.alignment,
        lineHeight: review ? 2 : style.lineHeight,
        leadingIndent: indent,
        characterSpacing: review ? 0 : style.letterSpacing * fontSize,
        margin: [list ? (list.depth + 1) * 18 : block.kind === "quote" ? 24 : !review ? (style.outerSpacing.left + style.innerSpacing.left) * .75 : 0, block.kind === "heading" ? 12 : 0, block.kind === "quote" ? 24 : !review ? (style.outerSpacing.right + style.innerSpacing.right) * .75 : 0, review ? 6 : style.paragraphSpacing * fontSize],
        preserveLeadingSpaces: block.kind === "code",
      });
    }
  });
  const definition: TDocumentDefinitions = {
    info: { title: project.title, author: project.author, subject: project.description, creator: "Arrakis" },
    pageSize: "A4", pageMargins: [72, 72, 72, 72],
    defaultStyle: { font: "Roboto", fontSize: 12, color: "#111111" },
    content,
    footer: (page) => ({ text: String(page), alignment: "center", fontSize: 10, margin: [0, 24, 0, 0] }),
  };
  return pdfMake.createPdf(definition).getBlob();
}
