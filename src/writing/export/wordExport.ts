import {
  AlignmentType, Bookmark, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel,
  ImageRun, InternalHyperlink, LevelFormat, LineRuleType, Packer, PageNumber, Paragraph, TextRun,
  type INumberingOptions, type ParagraphChild,
} from "docx";
import { displayText, exportFontName, type ExportManuscript, type ExportRun, type ExportSection } from "./manuscript";

export async function wordExport(manuscript: ExportManuscript): Promise<Blob> {
  const { project, options, sections, entries, cover } = manuscript;
  const review = options.presentation === "review";
  const paragraphs: Paragraph[] = [];
  const numbering: INumberingOptions["config"][number][] = [];
  const alignment = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED };
  const runChildren = (runs: ExportRun[], item: ExportSection, size?: number): ParagraphChild[] => runs.flatMap<ParagraphChild>((run) => {
    const { style } = item;
    const children = displayText(run.text, style, review).split("\n").map((text, index) => new TextRun({
      text, break: index ? 1 : undefined,
      font: run.code ? "Courier New" : review ? "Times New Roman" : exportFontName(style, project),
      size: size ?? (review ? 24 : style.fontSize * 1.5),
      bold: run.bold || (!review && style.fontWeight >= 600),
      italics: run.italic || (!review && style.italic),
      underline: run.underline || (!review && style.underline) ? {} : undefined,
      strike: run.strike || (!review && style.strikethrough),
      smallCaps: !review && style.textTransform === "small-caps",
      characterSpacing: !review ? Math.round(style.letterSpacing * style.fontSize * 15) : 0,
    }));
    return run.href ? [new ExternalHyperlink({ link: run.href, children })] : children;
  });
  if (cover) {
    const scale = Math.min(600 / cover.width, 860 / cover.height, 1);
    paragraphs.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: "png", data: cover.bytes, transformation: { width: Math.round(cover.width * scale), height: Math.round(cover.height * scale) }, altText: { title: `${project.title} cover`, description: "Book cover", name: "Cover" } })] }));
  }
  sections.forEach((item, sectionIndex) => {
    const { section, anchor, style, blocks, heading } = item;
    paragraphs.push(new Paragraph({
      pageBreakBefore: sectionIndex > 0 || !!cover,
      heading: heading ? HeadingLevel.HEADING_1 : undefined,
      keepNext: true,
      spacing: { before: 0, after: heading ? 360 : 0, line: heading ? 360 : 20, lineRule: LineRuleType.AT_LEAST },
      children: [new Bookmark({ id: anchor, children: heading ? runChildren([{ text: section.title || "Untitled section", bold: true }], item, review ? 32 : style.fontSize * 2) : [new TextRun({ text: "", size: 2 })] })],
    }));
    if (section.kind === "contents") {
      entries.forEach((entry) => paragraphs.push(new Paragraph({ spacing: { after: 180 }, children: [new InternalHyperlink({ anchor: entry.anchor, children: [new TextRun({ text: entry.section.title || "Untitled section", font: review ? "Times New Roman" : exportFontName(style, project), size: review ? 24 : style.fontSize * 1.5 })] })] })));
      return;
    }
    const groups = new Set<string>();
    let firstParagraph = true;
    blocks.forEach((block) => {
      if (block.kind === "image") {
        const image = manuscript.images.get(block.assetId!)!;
        const scale = Math.min(600 / image.width, 860 / image.height, 1);
        paragraphs.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 180, after: 180 }, children: [new ImageRun({
          type: "png", data: image.bytes,
          transformation: { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) },
          altText: { title: block.alt ?? "", description: block.alt ?? "", name: "Manuscript image" },
        })] }));
        return;
      }
      const fontSize = review ? 12 : style.fontSize * .75;
      const list = block.list;
      const reference = list ? `${anchor}-${list.group}` : undefined;
      if (list && reference && !groups.has(reference)) {
        groups.add(reference);
        numbering.push({ reference, levels: Array.from({ length: 9 }, (_, level) => ({ level, format: list.ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET, text: list.ordered ? `%${level + 1}.` : "•", start: list.start, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: (level + 1) * 360, hanging: 180 } } } })) });
      }
      const size = block.kind === "heading" ? fontSize * (1.5 - .08 * (block.level ?? 2)) * 2 : fontSize * 2;
      const firstLine = !review && block.kind === "paragraph" && !list && !(firstParagraph && style.flushFirstParagraph) ? Math.round(style.firstLineIndent * fontSize * 20) : 0;
      if (block.kind === "paragraph") firstParagraph = false;
      paragraphs.push(new Paragraph({
        children: block.kind === "rule" ? [] : runChildren(block.runs, item, size),
        heading: block.kind === "heading" ? HeadingLevel.HEADING_2 : undefined,
        alignment: review ? AlignmentType.LEFT : alignment[style.alignment],
        keepNext: block.kind === "heading",
        widowControl: true,
        numbering: reference ? { reference, level: Math.min(8, list!.depth) } : undefined,
        indent: list ? undefined : { firstLine, left: block.kind === "quote" ? 480 : !review ? Math.round((style.outerSpacing.left + style.innerSpacing.left) * 15) : 0, right: block.kind === "quote" ? 480 : !review ? Math.round((style.outerSpacing.right + style.innerSpacing.right) * 15) : 0 },
        spacing: { line: Math.round((review ? 2 : style.lineHeight) * 240), lineRule: LineRuleType.AUTO, before: block.kind === "heading" ? 240 : 0, after: Math.round((review ? 6 : style.paragraphSpacing * fontSize) * 20) },
        border: block.kind === "rule" ? { bottom: { style: BorderStyle.SINGLE, size: 6, color: "999999" } } : undefined,
      }));
    });
  });
  const footer = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 20, font: "Times New Roman" })] })] });
  const doc = new Document({
    title: project.title, creator: project.author, description: project.description, numbering: { config: numbering },
    styles: { default: { document: { run: { font: "Times New Roman", size: 24, color: "111111" } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } }, footers: { default: footer }, children: paragraphs }],
  });
  return Packer.toBlob(doc);
}
