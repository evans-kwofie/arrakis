import type { CSSProperties } from "react";
import { WritingProject, WritingSection } from "./types";
import { projectDesign, sectionTextStyle, writingFontFamily } from "./writingDesign";

export function manuscriptStyle(project: WritingProject, section: WritingSection): CSSProperties {
  const design = projectDesign(project);
  const textStyle = sectionTextStyle(project, section);
  return {
    "--manuscript-page-width": `${design.pageWidth}px`,
    "--manuscript-pad-top": `${design.pagePadding.top}px`,
    "--manuscript-pad-right": `${design.pagePadding.right}px`,
    "--manuscript-pad-bottom": `${design.pagePadding.bottom}px`,
    "--manuscript-pad-left": `${design.pagePadding.left}px`,
    "--manuscript-font-family": writingFontFamily(textStyle),
    "--manuscript-font-size": `${textStyle.fontSize}px`,
    "--manuscript-font-weight": textStyle.fontWeight,
    "--manuscript-font-style": textStyle.italic ? "italic" : "normal",
    "--manuscript-text-decoration": [textStyle.underline ? "underline" : "", textStyle.strikethrough ? "line-through" : ""].filter(Boolean).join(" ") || "none",
    "--manuscript-text-transform": textStyle.textTransform === "uppercase" ? "uppercase" : "none",
    "--manuscript-font-variant": textStyle.textTransform === "small-caps" ? "small-caps" : "normal",
    "--manuscript-line-height": textStyle.lineHeight,
    "--manuscript-letter-spacing": `${textStyle.letterSpacing}em`,
    "--manuscript-paragraph-gap": `${textStyle.paragraphSpacing}em`,
    "--manuscript-indent": `${textStyle.firstLineIndent}em`,
    "--manuscript-align": textStyle.alignment,
    "--manuscript-margin-top": `${textStyle.outerSpacing.top}em`,
    "--manuscript-margin-right": `${textStyle.outerSpacing.right}em`,
    "--manuscript-margin-bottom": `${textStyle.outerSpacing.bottom}em`,
    "--manuscript-margin-left": `${textStyle.outerSpacing.left}em`,
    "--manuscript-padding-top": `${textStyle.innerSpacing.top}em`,
    "--manuscript-padding-right": `${textStyle.innerSpacing.right}em`,
    "--manuscript-padding-bottom": `${textStyle.innerSpacing.bottom}em`,
    "--manuscript-padding-left": `${textStyle.innerSpacing.left}em`,
    "--manuscript-drop-lines": textStyle.dropCap.lines,
  } as CSSProperties;

}
