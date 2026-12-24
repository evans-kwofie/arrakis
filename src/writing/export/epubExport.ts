import { strToU8, zipSync, type Zippable } from "fflate";
import { writingFontDataUrl } from "../../data/writingProjects";
import { writingFontFamily } from "../writingDesign";
import type { WritingContent } from "../types";
import { displayText, exportFormats, safeLink, type ExportManuscript, type ExportSection } from "./manuscript";

function xml(value: unknown): string {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}
function contentHtml(node: WritingContent, imagePaths: Map<string, string>): string {
  const children = () => (node.content ?? []).map((child) => contentHtml(child, imagePaths)).join("");
  if (node.type === "text") {
    let text = xml(node.text);
    for (const mark of node.marks ?? []) {
      const tag = { bold: "strong", italic: "em", underline: "u", strike: "s", code: "code" }[mark.type];
      if (tag) text = `<${tag}>${text}</${tag}>`;
      const href = mark.type === "link" ? safeLink(mark.attrs?.href) : undefined;
      if (href) text = `<a href="${xml(href)}">${text}</a>`;
    }
    return text;
  }
  switch (node.type) {
    case "image": {
      const path = imagePaths.get(String(node.attrs?.assetId));
      if (!path) throw new Error("An image is missing from the EPUB export.");
      return `<figure><img src="${xml(path)}" alt="${xml(node.attrs?.alt)}" /></figure>`;
    }
    case "hardBreak": return "<br />";
    case "paragraph": return `<p>${children() || "<br />"}</p>`;
    case "heading": { const level = Math.min(6, Math.max(2, Number(node.attrs?.level) || 2)); return `<h${level}>${children()}</h${level}>`; }
    case "blockquote": return `<blockquote>${children()}</blockquote>`;
    case "bulletList": return `<ul>${children()}</ul>`;
    case "orderedList": return `<ol start="${Math.max(1, Number(node.attrs?.start) || 1)}">${children()}</ol>`;
    case "listItem": return `<li>${children()}</li>`;
    case "codeBlock": return `<pre><code>${children()}</code></pre>`;
    case "horizontalRule": return "<hr />";
    default: return children();
  }
}

export async function epubExport(manuscript: ExportManuscript): Promise<Blob> {
  const { project, options, sections, entries, cover } = manuscript;
  const review = options.presentation === "review";
  const language = project.language || "en";
  const page = (title: string, body: string, bodyClass = "") => `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xml(language)}" xml:lang="${xml(language)}"><head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="styles.css" /></head><body class="${bodyClass}">${body}</body></html>`;
  const files: Zippable = { mimetype: [strToU8("application/epub+zip"), { level: 0 }] };
  files["META-INF/container.xml"] = strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml" /></rootfiles></container>');
  const manifest: string[] = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />', '<item id="css" href="styles.css" media-type="text/css" />'];
  const spine: string[] = [];
  const imagePaths = new Map<string, string>();
  for (const [id, image] of manuscript.images) {
    const name = `images/image-${imagePaths.size + 1}.png`;
    imagePaths.set(id, name);
    files[`EPUB/${name}`] = image.bytes;
    manifest.push(`<item id="image-${imagePaths.size}" href="${name}" media-type="image/png" />`);
  }
  let css = 'body{margin:5%;color:#111;background:#fff;font-family:serif}h1,h2,h3{line-height:1.2;break-after:avoid}p{orphans:2;widows:2}a{color:inherit}blockquote{margin:1.5em}pre{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%;height:auto}figure{margin:1.25em 0;text-align:center;text-indent:0;break-inside:avoid}.cover{text-align:center}.cover img{max-height:95vh}.contents ol{list-style:none;padding:0}.contents li{margin:1em 0}.section-title{text-indent:0}.contents a{text-decoration:none}';
  if (!review) {
    const usedFonts = new Set(sections.map(({ style }) => style.fontFamily === "custom" ? style.fontAssetId : undefined));
    for (const [index, font] of (project.fonts ?? []).filter((font) => usedFonts.has(font.id)).entries()) {
      const extension = font.fileName.match(/\.(ttf|otf|woff2?)$/i)?.[1].toLowerCase() ?? "ttf";
      const name = `fonts/font-${index}.${extension}`;
      const url = await writingFontDataUrl(project.id, font);
      if (!url) throw new Error(`Could not load the font “${font.name}” for export.`);
      // Font assets are local base64 data URLs; decode directly without a network request.
      files[`EPUB/${name}`] = Uint8Array.from(atob(url.split(",")[1]), (character) => character.charCodeAt(0));
      const mime = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" }[extension];
      manifest.push(`<item id="font-${index}" href="${name}" media-type="${mime}" />`);
      css += `@font-face{font-family:${JSON.stringify(`ArrakisFont-${font.id}`)};src:url("${name}")}`;
    }
  }
  const links = (items: ExportSection[]) => `<ol>${items.map((item) => `<li><a href="${item.anchor}.xhtml#${item.anchor}">${xml(item.section.title || "Untitled section")}</a></li>`).join("")}</ol>`;
  if (cover) {
    files["EPUB/cover.png"] = cover.bytes;
    files["EPUB/cover.xhtml"] = strToU8(page("Cover", `<div epub:type="cover"><img src="cover.png" alt="${xml(project.title)} cover" /></div>`, "cover"));
    manifest.push('<item id="cover-image" href="cover.png" media-type="image/png" properties="cover-image" />', '<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml" />');
    spine.push('<itemref idref="cover-page" />');
  }
  for (const item of sections) {
    const { section, anchor, style, heading } = item;
    const body = section.kind === "contents"
      ? `<section class="contents" epub:type="toc"><h1>${xml(section.title)}</h1>${links(entries)}</section>`
      : `${heading ? `<h1 class="section-title">${xml(displayText(section.title, style, review))}</h1>` : ""}${contentHtml(section.content, imagePaths)}`;
    files[`EPUB/${anchor}.xhtml`] = strToU8(page(section.title, `<section id="${anchor}">${body}</section>`, anchor));
    manifest.push(`<item id="${anchor}" href="${anchor}.xhtml" media-type="application/xhtml+xml" />`);
    spine.push(`<itemref idref="${anchor}" />`);
    css += review ? `.${anchor}{font-family:serif;font-size:12pt;line-height:2;text-align:left}.${anchor} p{margin:0 0 1em;text-indent:0}`
      : `.${anchor}{font-family:${writingFontFamily(style)};font-size:${style.fontSize * .75}pt;line-height:${style.lineHeight};font-weight:${style.fontWeight};font-style:${style.italic ? "italic" : "normal"};text-align:${style.alignment};letter-spacing:${style.letterSpacing}em;text-transform:${style.textTransform === "uppercase" ? "uppercase" : "none"};font-variant:${style.textTransform === "small-caps" ? "small-caps" : "normal"};text-decoration:${[style.underline ? "underline" : "", style.strikethrough ? "line-through" : ""].filter(Boolean).join(" ") || "none"}}.${anchor} p{margin:0 0 ${style.paragraphSpacing}em;text-indent:${style.firstLineIndent}em}.${anchor} li p{text-indent:0}`;
    if (!review && style.flushFirstParagraph) css += `.${anchor} section>p:first-of-type{text-indent:0}`;
    if (!review && style.dropCap.enabled) css += `.${anchor} section>p:first-of-type::first-letter{float:left;font-size:${style.dropCap.lines * .82}em;line-height:.76;padding:.08em .12em 0 0}`;
  }
  const navEntries = entries.length ? entries : sections.filter(({ section }) => section.kind !== "contents");
  files["EPUB/nav.xhtml"] = strToU8(page("Contents", `<nav epub:type="toc" id="toc"><h1>Contents</h1>${links(navEntries.length ? navEntries : sections)}</nav>`));
  files["EPUB/styles.css"] = strToU8(css);
  files["EPUB/package.opf"] = strToU8(`<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${xml(language)}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:uuid:${xml(project.id)}</dc:identifier><dc:title>${xml(project.title)}</dc:title><dc:language>${xml(language)}</dc:language>${project.author ? `<dc:creator>${xml(project.author)}</dc:creator>` : ""}${project.publisher ? `<dc:publisher>${xml(project.publisher)}</dc:publisher>` : ""}${project.description ? `<dc:description>${xml(project.description)}</dc:description>` : ""}<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, "Z")}</meta></metadata><manifest>${manifest.join("")}</manifest><spine>${spine.join("")}</spine></package>`);
  const bytes = zipSync(files, { level: 6 });
  return new Blob([new Uint8Array(bytes)], { type: exportFormats.epub.mime });
}
