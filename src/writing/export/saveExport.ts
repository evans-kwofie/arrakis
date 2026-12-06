import { invoke, isTauri } from "@tauri-apps/api/core";
import { exportFileName, type ExportFormat } from "./manuscript";

export async function saveExport(blob: Blob, title: string, format: ExportFormat): Promise<string | null> {
  const fileName = exportFileName(title, format);
  if (isTauri()) {
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    return invoke<string | null>("export_writing_document", { fileName, format, bytes });
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = fileName;
  document.body.append(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return fileName;
}
