import type { WritingProject, WritingSection } from "../types";
import { prepareManuscript, type ExportOptions } from "./manuscript";

export async function generateExport(project: WritingProject, sections: WritingSection[], options: ExportOptions): Promise<Blob> {
  const manuscript = await prepareManuscript(project, sections, options);
  switch (options.format) {
    case "docx": return (await import("./wordExport")).wordExport(manuscript);
    case "pdf": return (await import("./pdfExport")).pdfExport(manuscript);
    case "epub": return (await import("./epubExport")).epubExport(manuscript);
  }
}
