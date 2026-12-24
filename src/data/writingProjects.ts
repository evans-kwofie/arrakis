import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { LoadedWritingProject, WritingAsset, WritingFont, WritingProject, WritingSection, WritingSectionKind, WritingTemplate } from "../writing/types";
import { forgetStudioSection } from "../writing/studioPreferences";
import { defaultWritingDesign } from "../writing/writingDesign";

const PROJECTS_KEY = "arrakis-writing-projects-preview";
const SECTIONS_KEY = "arrakis-writing-sections-preview";

function emptyDocument(): WritingSection["content"] {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

function browserProjects(): WritingProject[] {
  try { return JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? "[]") as WritingProject[]; }
  catch { return []; }
}

function browserSections(): WritingSection[] {
  try { return JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "[]") as WritingSection[]; }
  catch { return []; }
}

export async function listWritingProjects() {
  if (isTauri()) return invoke<WritingProject[]>("list_writing_projects");
  return browserProjects().sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function writingProjectsPath() {
  if (isTauri()) return invoke<string>("writing_projects_path");
  return "Browser preview storage";
}

export async function chooseWritingProjectsPath() {
  if (!isTauri()) return undefined;
  const selected = await open({ directory: true, multiple: false, title: "Choose where Arrakis keeps your writing projects" });
  if (!selected) return undefined;
  return invoke<string>("set_writing_projects_path", { path: selected });
}

export async function saveWritingProject(project: WritingProject) {
  const saved = { ...project, updatedAt: Date.now() };
  if (isTauri()) await invoke("save_writing_project", { project: saved });
  else localStorage.setItem(PROJECTS_KEY, JSON.stringify([saved, ...browserProjects().filter((item) => item.id !== saved.id)]));
  return saved;
}

export async function deleteWritingProject(projectId: string) {
  if (isTauri()) await invoke("delete_writing_project", { projectId });
  else {
    const previousSections = localStorage.getItem(SECTIONS_KEY);
    localStorage.setItem(SECTIONS_KEY, JSON.stringify(browserSections().filter((section) => section.projectId !== projectId)));
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(browserProjects().filter((project) => project.id !== projectId)));
    } catch (error) {
      if (previousSections === null) localStorage.removeItem(SECTIONS_KEY);
      else localStorage.setItem(SECTIONS_KEY, previousSections);
      throw error;
    }
  }
  try { forgetStudioSection(projectId); }
  catch { /* Remembered cursor state must not turn a completed deletion into an error. */ }
}

export async function saveWritingSection(section: WritingSection) {
  const saved = { ...section, updatedAt: Date.now() };
  if (isTauri()) await invoke("save_writing_section", { projectId: saved.projectId, section: saved });
  else localStorage.setItem(SECTIONS_KEY, JSON.stringify([saved, ...browserSections().filter((item) => item.id !== saved.id)]));
  return saved;
}

export async function deleteWritingSection(projectId: string, sectionId: string) {
  if (isTauri()) await invoke("delete_writing_section", { projectId, sectionId });
  else localStorage.setItem(SECTIONS_KEY, JSON.stringify(browserSections().filter((item) => item.id !== sectionId)));
}

function chooseBrowserImages(): Promise<WritingAsset[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      const assets = await Promise.all(files.map((file) => new Promise<WritingAsset>((done, reject) => {
        const reader = new FileReader();
        reader.onload = () => done({ id: crypto.randomUUID(), name: file.name, fileName: file.name, mediaType: file.type, size: file.size, createdAt: Date.now(), dataUrl: String(reader.result) });
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      })));
      resolve(assets);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function importWritingAssets(projectId: string) {
  if (!isTauri()) return chooseBrowserImages();
  const selected = await open({
    multiple: true,
    directory: false,
    title: "Add images to this manuscript",
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
  });
  if (!selected) return [];
  const paths = Array.isArray(selected) ? selected : [selected];
  return invoke<WritingAsset[]>("import_writing_assets", { projectId, paths });
}

export async function writingAssetDataUrl(projectId: string, asset: WritingAsset) {
  if (asset.dataUrl) return asset.dataUrl;
  if (!isTauri()) return "";
  const bytes = await invoke<number[]>("read_writing_asset", { projectId, fileName: asset.fileName });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: asset.mediaType }));
  });
}

function chooseBrowserFonts(): Promise<WritingFont[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".ttf,.otf,.woff,.woff2";
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      const fonts = await Promise.all(files.map((file) => new Promise<WritingFont>((done, reject) => {
        const reader = new FileReader();
        reader.onload = () => done({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ""), fileName: file.name, mediaType: file.type || "font/ttf", size: file.size, createdAt: Date.now(), dataUrl: String(reader.result) });
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      })));
      resolve(fonts);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function importWritingFonts(projectId: string) {
  if (!isTauri()) return chooseBrowserFonts();
  const selected = await open({ multiple: true, directory: false, title: "Add fonts to this manuscript", filters: [{ name: "Fonts", extensions: ["ttf", "otf", "woff", "woff2"] }] });
  if (!selected) return [];
  return invoke<WritingFont[]>("import_writing_fonts", { projectId, paths: Array.isArray(selected) ? selected : [selected] });
}

export async function writingFontDataUrl(projectId: string, font: WritingFont) {
  if (font.dataUrl) return font.dataUrl;
  if (!isTauri()) return "";
  const bytes = await invoke<number[]>("read_writing_asset", { projectId, fileName: font.fileName });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: font.mediaType }));
  });
}

export async function loadWritingProject(projectId: string): Promise<LoadedWritingProject> {
  if (isTauri()) {
    const loaded = await invoke<LoadedWritingProject>("load_writing_project", { projectId });
    const metadata = new Map(loaded.project.sections.map((section) => [section.id, section]));
    return { ...loaded, sections: loaded.sections.map((section) => ({ ...section, ...metadata.get(section.id), content: section.content })) };
  }
  const project = browserProjects().find((item) => item.id === projectId);
  if (!project) throw new Error("Writing project not found");
  const metadata = new Map(project.sections.map((section) => [section.id, section]));
  return { project, sections: browserSections().filter((item) => item.projectId === projectId).map((section) => ({ ...section, ...metadata.get(section.id), content: section.content })) };
}

export async function createWritingProject(input: { title: string; author: string; template: WritingTemplate }) {
  const now = Date.now();
  const id = crypto.randomUUID();
  const opening = {
    fiction: { kind: "chapter", title: "Chapter One" },
    nonfiction: { kind: "introduction", title: "Introduction" },
    poetry: { kind: "poem", title: "Untitled Poem" },
    custom: { kind: "section", title: "Untitled Section" },
  } satisfies Record<WritingTemplate, { kind: WritingSectionKind; title: string }>;
  const firstSection = makeWritingSection(id, opening[input.template].kind, opening[input.template].title, 0);
  const authorWords = input.author.trim().split(/\s+/).filter(Boolean);
  const project: WritingProject = {
    id,
    title: input.title.trim() || "Untitled Book",
    author: input.author.trim(),
    language: "en-US",
    template: input.template,
    identifiers: [],
    sections: [sectionMeta(firstSection)],
    assets: [],
    collaborators: authorWords.length ? [{
      id: crypto.randomUUID(),
      role: "primary-author",
      firstName: authorWords[0],
      middleName: authorWords.length > 2 ? authorWords.slice(1, -1).join(" ") : undefined,
      lastName: authorWords.length > 1 ? authorWords[authorWords.length - 1] : "",
    }] : [],
    fonts: [],
    design: defaultWritingDesign,
    createdAt: now,
    updatedAt: now,
  };
  const savedProject = await saveWritingProject(project);
  await saveWritingSection(firstSection);
  return savedProject;
}

export function makeWritingSection(projectId: string, kind: WritingSectionKind, title: string, order: number, parentId?: string): WritingSection {
  const now = Date.now();
  return { id: crypto.randomUUID(), projectId, title, kind, parentId, order, status: "planned", createdAt: now, updatedAt: now, content: emptyDocument() };
}

export function sectionMeta(section: WritingSection) {
  const { projectId: _projectId, content: _content, ...meta } = section;
  return meta;
}
