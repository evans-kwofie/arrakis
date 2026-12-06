import { WritingDesign, WritingFontFamily, WritingProject, WritingSection, WritingTextStyle } from "./types";

export const writingFontOptions: Array<{ value: Exclude<WritingFontFamily, "custom">; label: string }> = [
  { value: "literary", label: "Iowan Old Style" },
  { value: "baskerville", label: "Baskerville" },
  { value: "charter", label: "Charter" },
  { value: "palatino", label: "Palatino" },
  { value: "garamond", label: "Garamond" },
  { value: "georgia", label: "Georgia" },
  { value: "classic", label: "Times New Roman" },
  { value: "book-antiqua", label: "Book Antiqua" },
  { value: "modern", label: "System Sans" },
  { value: "avenir", label: "Avenir Next" },
  { value: "helvetica", label: "Helvetica Neue" },
  { value: "optima", label: "Optima" },
  { value: "gill-sans", label: "Gill Sans" },
  { value: "trebuchet", label: "Trebuchet MS" },
  { value: "system-mono", label: "System Mono" },
  { value: "menlo", label: "Menlo" },
  { value: "consolas", label: "Consolas" },
];

export const regularTextStyle: WritingTextStyle = {
  id: "regular-text",
  name: "Regular text",
  fontFamily: "literary",
  fontSize: 19,
  fontWeight: 400,
  italic: false,
  underline: false,
  strikethrough: false,
  textTransform: "none",
  lineHeight: 1.82,
  letterSpacing: 0,
  paragraphSpacing: 1.25,
  firstLineIndent: 0,
  flushFirstParagraph: true,
  alignment: "left",
  outerSpacing: { top: 0, right: 0, bottom: 0, left: 0 },
  innerSpacing: { top: 0, right: 0, bottom: 0, left: 0 },
  dropCap: { enabled: false, lines: 3, letters: 1, preserveQuote: true },
};

export const poetryTextStyle: WritingTextStyle = {
  ...regularTextStyle,
  id: "poetry-text",
  name: "Poetry",
  fontSize: 20,
  lineHeight: 1.9,
  paragraphSpacing: 1.6,
};

export const defaultWritingDesign: WritingDesign = {
  pageWidth: 800,
  pagePadding: { top: 76, right: 82, bottom: 110, left: 82 },
  styles: [regularTextStyle, poetryTextStyle],
};

function completeStyle(style: Partial<WritingTextStyle> & Pick<WritingTextStyle, "id" | "name">): WritingTextStyle {
  return {
    ...regularTextStyle,
    ...style,
    outerSpacing: { ...regularTextStyle.outerSpacing, ...style.outerSpacing },
    innerSpacing: { ...regularTextStyle.innerSpacing, ...style.innerSpacing },
    dropCap: { ...regularTextStyle.dropCap, ...style.dropCap },
  };
}

export function projectDesign(project: WritingProject): WritingDesign {
  const stored = project.design;
  if (!stored) return defaultWritingDesign;
  const styles = stored.styles?.length ? stored.styles.map(completeStyle) : defaultWritingDesign.styles;
  return {
    pageWidth: stored.pageWidth ?? defaultWritingDesign.pageWidth,
    pagePadding: { ...defaultWritingDesign.pagePadding, ...stored.pagePadding },
    styles,
  };
}

export function sectionTextStyle(project: WritingProject, section: WritingSection) {
  const design = projectDesign(project);
  const fallbackId = section.kind === "poem" ? "poetry-text" : "regular-text";
  return design.styles.find((style) => style.id === section.styleId)
    ?? design.styles.find((style) => style.id === fallbackId)
    ?? design.styles[0]
    ?? regularTextStyle;
}

export function writingFontFamily(style: WritingTextStyle) {
  if (style.fontFamily === "custom") return style.fontAssetId ? `"ArrakisFont-${style.fontAssetId}", Georgia, serif` : "Georgia, serif";
  const families: Record<Exclude<WritingFontFamily, "custom">, string> = {
    literary: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
    baskerville: "Baskerville, 'Baskerville Old Face', Georgia, serif",
    charter: "Charter, 'Bitstream Charter', Georgia, serif",
    palatino: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif",
    garamond: "Garamond, 'Adobe Garamond Pro', Georgia, serif",
    georgia: "Georgia, 'Times New Roman', serif",
    classic: "'Times New Roman', Times, serif",
    "book-antiqua": "'Book Antiqua', Palatino, Georgia, serif",
    modern: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    avenir: "'Avenir Next', Avenir, 'Segoe UI', sans-serif",
    helvetica: "'Helvetica Neue', Helvetica, Arial, sans-serif",
    optima: "Optima, Candara, 'Segoe UI', sans-serif",
    "gill-sans": "'Gill Sans', 'Gill Sans MT', Calibri, sans-serif",
    trebuchet: "'Trebuchet MS', Arial, sans-serif",
    "system-mono": "ui-monospace, 'SFMono-Regular', Consolas, monospace",
    menlo: "Menlo, Monaco, Consolas, monospace",
    consolas: "Consolas, 'Courier New', monospace",
  };
  return families[style.fontFamily] ?? families.literary;
}
