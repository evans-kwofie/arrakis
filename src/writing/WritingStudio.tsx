import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/icons/ArrowLeft";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/icons/BookOpenText";
import { FileTextIcon } from "@phosphor-icons/react/dist/icons/FileText";
import { ExportIcon } from "@phosphor-icons/react/dist/icons/Export";
import { GearSixIcon } from "@phosphor-icons/react/dist/icons/GearSix";
import { ImageIcon } from "@phosphor-icons/react/dist/icons/Image";
import { TextAaIcon } from "@phosphor-icons/react/dist/icons/TextAa";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { SidebarSimpleIcon } from "@phosphor-icons/react/dist/icons/SidebarSimple";
import { CornersInIcon } from "@phosphor-icons/react/dist/icons/CornersIn";
import { CornersOutIcon } from "@phosphor-icons/react/dist/icons/CornersOut";
import { deleteWritingSection, loadWritingProject, makeWritingSection, saveWritingProject, saveWritingSection, sectionMeta, writingProjectsPath } from "../data/writingProjects";
import { Button } from "../ui/Button";
import { ContentsPage, ContentsSettings } from "./ContentsPage";
import { ManuscriptEditor } from "./ManuscriptEditor";
import { WritingContents } from "./WritingContents";
import { SectionPicker } from "./SectionPicker";
import { WritingAssetsPanel } from "./WritingAssetsPanel";
import { WritingDesignPanel } from "./WritingDesignPanel";
import { WritingFontLoader } from "./WritingFontLoader";
import { CollaboratorsEditor } from "./CollaboratorsEditor";
import { projectCollaborators } from "./collaborators";
import { WritingCover } from "./WritingCover";
import { LoadedWritingProject, WritingContent, WritingProject, WritingSection, WritingSectionStatus } from "./types";
import { studioSidebarShortcuts } from "./studioShortcuts";
import { WritingExportPanel } from "./WritingExportPanel";
import { StudioSettings } from "./StudioSettings";
import { lastStudioSection, readStudioPreferences, rememberStudioSection, saveStudioPreferences, StudioPreferences } from "./studioPreferences";
import "./WritingStudio.css";

type Props = { projectId: string; onBack: () => void };
type Inspector = "book" | "section" | "assets" | "design" | "settings" | "export";
type SaveState = "saved" | "saving" | "error";

export function WritingStudio({ projectId, onBack }: Props) {
  const manuscriptEditor = useRef<Editor | null>(null);
  const onEditorReady = useCallback((editor: Editor | null) => { manuscriptEditor.current = editor; }, []);
  const [preferences, setPreferences] = useState(readStudioPreferences);
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const [preferenceError, setPreferenceError] = useState("");
  const [loaded, setLoaded] = useState<LoadedWritingProject>();
  const [selectedId, setSelectedId] = useState<string>();
  const [inspector, setInspector] = useState<Inspector>("section");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [storagePath, setStoragePath] = useState("");
  const [binderOpen, setBinderOpen] = useState(() => !preferences.rememberSidebars || preferences.binderOpen);
  const [inspectorOpen, setInspectorOpen] = useState(() => !preferences.rememberSidebars || preferences.inspectorOpen);
  const contentsToggle = useRef<HTMLButtonElement>(null);
  const inspectorToggle = useRef<HTMLButtonElement>(null);
  const sidebarShortcuts = studioSidebarShortcuts();
  const previousSides = useRef({ binder: true, inspector: true });
  const projectRef = useRef<WritingProject | undefined>(undefined);
  const pendingSection = useRef<WritingSection | undefined>(undefined);
  const sectionTimer = useRef<number | undefined>(undefined);
  const projectTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    Promise.all([loadWritingProject(projectId), writingProjectsPath()]).then(([project, path]) => {
      const sorted = [...project.sections].sort((a, b) => a.order - b.order);
      const firstSection = sorted[0];
      const promotePoemTitle = project.project.template === "poetry"
        && project.project.title === "Untitled Book"
        && firstSection?.kind === "poem"
        && firstSection.title.trim()
        && firstSection.title !== "Untitled Poem";
      const migratedCollaborators = projectCollaborators(project.project);
      const needsCollaboratorMigration = !project.project.collaborators && migratedCollaborators.length > 0;
      const nextProject = {
        ...project.project,
        ...(promotePoemTitle ? { title: firstSection.title.trim() } : {}),
        ...(needsCollaboratorMigration ? { collaborators: migratedCollaborators } : {}),
        ...((promotePoemTitle || needsCollaboratorMigration) ? { updatedAt: Date.now() } : {}),
      };
      const next = { project: { ...nextProject, sections: nextProject.sections }, sections: sorted };
      projectRef.current = next.project;
      setLoaded(next);
      const remembered = preferencesRef.current.reopenLastSection ? lastStudioSection(projectId) : undefined;
      selectSection(sorted.find((section) => section.id === remembered)?.id ?? sorted[0]?.id);
      setStoragePath(path);
      if (promotePoemTitle || needsCollaboratorMigration) void saveWritingProject(nextProject);
    });
  }, [projectId]);

  useEffect(() => () => {
    window.clearTimeout(sectionTimer.current);
    window.clearTimeout(projectTimer.current);
    if (pendingSection.current) void saveWritingSection(pendingSection.current);
    if (projectRef.current) void saveWritingProject(projectRef.current);
  }, []);

  function changePreferences(changes: Partial<StudioPreferences>) {
    const next = { ...preferencesRef.current, ...changes, binderOpen, inspectorOpen };
    preferencesRef.current = next;
    setPreferences(next);
    try {
      saveStudioPreferences(next);
      if (next.reopenLastSection && selectedId) rememberStudioSection(projectId, selectedId);
      setPreferenceError("");
    } catch { setPreferenceError("Preferences could not be saved on this device."); }
  }

  function changeSidebarVisibility(binder: boolean, inspector: boolean) {
    setBinderOpen(binder);
    setInspectorOpen(inspector);
    if (!preferencesRef.current.rememberSidebars) return;
    const next = { ...preferencesRef.current, binderOpen: binder, inspectorOpen: inspector };
    preferencesRef.current = next;
    setPreferences(next);
    try { saveStudioPreferences(next); setPreferenceError(""); }
    catch { setPreferenceError("Your sidebar layout could not be remembered on this device."); }
  }

  function handleWorkspaceShortcut(event: KeyboardEvent) {
    if (!projectRef.current || event.defaultPrevented || event.isComposing || event.altKey) return;
    const modifier = sidebarShortcuts.mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!modifier || !event.shiftKey) return;
    // Use the number-key codes because Shift produces different characters across layouts.
    const toggleContents = event.code === sidebarShortcuts.contents.code;
    const toggleInspector = event.code === sidebarShortcuts.inspector.code;
    if (!toggleContents && !toggleInspector) return;
    const target = event.target instanceof Element ? event.target : null;
    // Leave dialogs and their focused controls undisturbed, including portaled dialogs.
    if (target?.closest('[role="dialog"], dialog') || document.querySelector('[aria-modal="true"], dialog[open]')) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (toggleInspector) {
      if (inspectorOpen && target?.closest(".studio-inspector")) inspectorToggle.current?.focus();
      changeSidebarVisibility(binderOpen, !inspectorOpen);
    } else {
      if (binderOpen && target?.closest(".studio-binder")) contentsToggle.current?.focus();
      changeSidebarVisibility(!binderOpen, inspectorOpen);
    }
  }

  const workspaceShortcutRef = useRef(handleWorkspaceShortcut);
  workspaceShortcutRef.current = handleWorkspaceShortcut;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => workspaceShortcutRef.current(event);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  function selectSection(id: string | undefined) {
    setSelectedId(id);
    if (!preferencesRef.current.reopenLastSection || !id) return;
    try { rememberStudioSection(projectId, id); }
    catch { setPreferenceError("Your last section could not be remembered on this device."); }
  }

  const project = loaded?.project;
  const sections = loaded?.sections ?? [];
  const selected = sections.find((section) => section.id === selectedId);
  const orderedSections = useMemo(() => [...sections].sort((a, b) => a.order - b.order), [sections]);

  function replaceProject(next: WritingProject) {
    projectRef.current = next;
    setLoaded((current) => current ? { ...current, project: next } : current);
  }

  function queueProject(changes: Partial<WritingProject>) {
    if (!projectRef.current) return;
    const next = { ...projectRef.current, ...changes, updatedAt: Date.now() };
    replaceProject(next);
    setSaveState("saving");
    window.clearTimeout(projectTimer.current);
    projectTimer.current = window.setTimeout(() => {
      void saveWritingProject(projectRef.current ?? next).then(() => setSaveState(pendingSection.current ? "saving" : "saved")).catch(() => setSaveState("error"));
    }, 500);
  }

  function updateSectionState(next: WritingSection) {
    setLoaded((current) => current ? { ...current, sections: current.sections.map((section) => section.id === next.id ? next : section) } : current);
    if (!projectRef.current) return;
    const nextProject = { ...projectRef.current, sections: projectRef.current.sections.map((meta) => meta.id === next.id ? sectionMeta(next) : meta), updatedAt: Date.now() };
    projectRef.current = nextProject;
    setLoaded((current) => current ? { ...current, project: nextProject } : current);
  }

  async function flushSection() {
    window.clearTimeout(sectionTimer.current);
    const section = pendingSection.current;
    if (!section) return;
    pendingSection.current = undefined;
    try {
      await saveWritingSection(section);
      if (projectRef.current) await saveWritingProject(projectRef.current);
      setSaveState(pendingSection.current ? "saving" : "saved");
    } catch { setSaveState("error"); }
  }

  function queueSection(next: WritingSection) {
    if (pendingSection.current && pendingSection.current.id !== next.id) void flushSection();
    pendingSection.current = next;
    updateSectionState(next);
    const currentProject = projectRef.current;
    const firstSectionId = currentProject?.sections.reduce((first, section) => section.order < first.order ? section : first, currentProject.sections[0])?.id;
    if (currentProject?.template === "poetry" && currentProject.title === "Untitled Book" && firstSectionId === next.id && next.kind === "poem" && next.title.trim() && next.title !== "Untitled Poem") {
      replaceProject({ ...currentProject, title: next.title.trim(), updatedAt: Date.now() });
    }
    setSaveState("saving");
    window.clearTimeout(sectionTimer.current);
    sectionTimer.current = window.setTimeout(() => void flushSection(), 650);
  }

  function changeContent(content: WritingContent, words: number) {
    if (!selected) return;
    queueSection({ ...selected, content, wordCount: words, status: selected.status === "planned" && words > 0 ? "drafting" : selected.status, updatedAt: Date.now() });
  }

  async function addSection(choice: { kind: WritingSection["kind"]; title: string }) {
    if (!projectRef.current) return;
    const section = makeWritingSection(projectId, choice.kind, choice.title, projectRef.current.sections.length);
    const nextProject = { ...projectRef.current, sections: [...projectRef.current.sections, sectionMeta(section)], updatedAt: Date.now() };
    projectRef.current = nextProject;
    setLoaded((current) => current ? { project: nextProject, sections: [...current.sections, section] } : current);
    selectSection(section.id);
    setPickerOpen(false);
    setInspector("section");
    setSaveState("saving");
    try { await Promise.all([saveWritingSection(section), saveWritingProject(nextProject)]); setSaveState("saved"); }
    catch { setSaveState("error"); }
  }

  async function deleteSection(section: WritingSection) {
    if (!projectRef.current) return;
    window.clearTimeout(sectionTimer.current);
    window.clearTimeout(projectTimer.current);
    if (pendingSection.current?.id === section.id) pendingSection.current = undefined;

    const currentIndex = orderedSections.findIndex((item) => item.id === section.id);
    const remaining = orderedSections
      .filter((item) => item.id !== section.id)
      .map((item, order) => ({ ...item, order }));
    const nextProject = {
      ...projectRef.current,
      sections: remaining.map(sectionMeta),
      updatedAt: Date.now(),
    };
    const nextSelected = remaining[currentIndex] ?? remaining[currentIndex - 1];

    projectRef.current = nextProject;
    setLoaded({ project: nextProject, sections: remaining });
    selectSection(nextSelected?.id);
    setSaveState("saving");
    try {
      await Promise.all([deleteWritingSection(projectId, section.id), saveWritingProject(nextProject)]);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  function reorderSection(sectionId: string, to: number) {
    if (!projectRef.current) return;
    const ordered = [...orderedSections];
    const from = ordered.findIndex((section) => section.id === sectionId);
    if (from < 0 || to < 0 || to >= ordered.length || from === to) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    const reordered = ordered.map((section, order) => ({ ...section, order }));
    // A pending manuscript save must retain the new position as well as its text.
    if (pendingSection.current) {
      const order = reordered.findIndex((section) => section.id === pendingSection.current?.id);
      if (order >= 0) pendingSection.current = { ...pendingSection.current, order };
    }
    setLoaded((current) => current ? { ...current, sections: reordered } : current);
    // Replace any scheduled project save that still contains the previous order.
    queueProject({ sections: reordered.map(sectionMeta) });
  }

  function openSection(id: string) {
    if (!sections.some((section) => section.id === id)) return;
    void flushSection();
    selectSection(id);
    setInspector((current) => current === "assets" ? "assets" : "section");
  }

  function toggleFocusMode() {
    if (!binderOpen && !inspectorOpen) {
      changeSidebarVisibility(previousSides.current.binder, previousSides.current.inspector || !previousSides.current.binder);
      return;
    }
    previousSides.current = { binder: binderOpen, inspector: inspectorOpen };
    changeSidebarVisibility(false, false);
  }

  if (!loaded || !project) return <main className="writing-studio writing-studio-loading">Opening manuscript…</main>;

  return <main className="writing-studio">
    <WritingFontLoader project={project} />
    <header className="studio-titlebar"><button onClick={onBack}><ArrowLeftIcon size={16} /> Projects</button><div><strong>{project.title}</strong><small>{saveState === "saving" ? "Saving locally…" : saveState === "error" ? "Could not save" : "Saved on this device"}</small></div><nav className="studio-view-controls" aria-label="Workspace layout"><span title={storagePath}>{project.author || "Author not set"}</span><button ref={contentsToggle} aria-keyshortcuts={sidebarShortcuts.contents.aria} className={!binderOpen ? "collapsed" : ""} onClick={() => changeSidebarVisibility(!binderOpen, inspectorOpen)} aria-label={binderOpen ? "Hide contents" : "Show contents"} data-tooltip={`${binderOpen ? "Hide contents" : "Show contents"} · ${sidebarShortcuts.contents.label}`}><SidebarSimpleIcon size={17} weight={binderOpen ? "fill" : "light"} /></button><button className={!binderOpen && !inspectorOpen ? "active" : ""} onClick={toggleFocusMode} aria-label={!binderOpen && !inspectorOpen ? "Exit focus mode" : "Enter focus mode"} aria-pressed={!binderOpen && !inspectorOpen} data-tooltip={!binderOpen && !inspectorOpen ? "Exit focus mode" : "Focus on manuscript"}>{!binderOpen && !inspectorOpen ? <CornersInIcon size={17} /> : <CornersOutIcon size={17} />}</button><button ref={inspectorToggle} aria-keyshortcuts={sidebarShortcuts.inspector.aria} className={!inspectorOpen ? "collapsed inspector-toggle" : "inspector-toggle"} onClick={() => changeSidebarVisibility(binderOpen, !inspectorOpen)} aria-label={inspectorOpen ? "Hide inspector" : "Show inspector"} data-tooltip={`${inspectorOpen ? "Hide inspector" : "Show inspector"} · ${sidebarShortcuts.inspector.label}`}><SidebarSimpleIcon size={17} weight={inspectorOpen ? "fill" : "light"} /></button></nav></header>
    <div className={`studio-layout ${!binderOpen ? "binder-collapsed" : ""} ${!inspectorOpen ? "inspector-collapsed" : ""}`}>
      {binderOpen && <aside className="studio-binder">
        <header><WritingCover project={project} className="studio-book-mark" iconSize={19} /><div><strong>{project.title}</strong><small>{project.author || "Untitled author"}</small></div></header>
        <div className="binder-heading"><small>CONTENTS</small><button onClick={() => setPickerOpen(true)} aria-label="Add section"><PlusIcon size={14} /></button></div>
        <WritingContents showWordCounts={preferences.showWordCounts} sections={orderedSections} selectedId={selectedId} onMove={reorderSection} onSelect={openSection} />
        <footer><span>{preferences.showWordCounts && <>{project.sections.reduce((total, section) => total + (section.wordCount ?? 0), 0).toLocaleString()} words</>}</span><button onClick={() => setPickerOpen(true)}><PlusIcon size={13} /> New section</button></footer>
      </aside>}
      <section className="studio-workspace">
        {selected ? <><header className="studio-section-heading"><div><small>{selected.kind.replace(/-/g, " ").toUpperCase()}</small><h1>{selected.title}</h1></div><span>{selected.kind === "contents" ? "Automatically generated" : `${preferences.showWordCounts ? `${selected.wordCount ?? 0} words · ` : ""}${selected.status}`}</span></header><div className="studio-section-body" id={`section-${selected.id}`}>{selected.kind === "contents" ? <ContentsPage key={selected.id} project={project} section={selected} sections={sections} onNavigate={openSection} onSectionChange={queueSection} /> : <ManuscriptEditor key={selected.id} preferences={preferences} project={project} section={selected} onChange={changeContent} onEditorReady={onEditorReady} onOpenImages={() => { setInspector("assets"); changeSidebarVisibility(binderOpen, true); }} />}</div></> : <div className="studio-no-section">
          <div className="studio-empty-content">
            <div className="studio-empty-mark" aria-hidden="true"><span><FileTextIcon size={34} weight="light" /></span></div>
            <small>YOUR MANUSCRIPT</small>
            <h2>Start your manuscript</h2>
            <p>Add a chapter, poem, or section to begin writing. You can arrange the rest as you go.</p>
            <Button variant="primary" onClick={() => setPickerOpen(true)}><PlusIcon size={15} aria-hidden="true" /> Add first section</Button>
          </div>
        </div>}
      </section>
      {inspectorOpen && <aside className="studio-inspector">
        <div className="inspector-panel">{inspector === "export" ? <WritingExportPanel project={project} sections={sections} /> : inspector === "settings" ? <StudioSettings preferences={preferences} onChange={changePreferences} preferenceError={preferenceError} storagePath={storagePath} projectId={projectId} saveState={saveState} /> : inspector === "book" ? <BookInspector project={project} onChange={queueProject} onOpenAssets={() => setInspector("assets")} /> : inspector === "assets" ? <WritingAssetsPanel project={project} sections={sections} onChange={queueProject} canInsert={!!selected && selected.kind !== "contents"} onInsert={(asset) => manuscriptEditor.current?.chain().focus().insertContent({ type: "image", attrs: { assetId: asset.id, alt: asset.name.replace(/\.[^.]+$/, "") } }).run() ?? false} /> : inspector === "design" && selected ? <WritingDesignPanel project={project} section={selected} onProjectChange={queueProject} onSectionChange={queueSection} /> : selected ? <SectionInspector section={selected} sections={sections} onChange={queueSection} onDelete={() => void deleteSection(selected)} /> : null}</div>
        <nav aria-label="Inspector"><button className={inspector === "design" ? "selected" : ""} onClick={() => setInspector("design")} aria-label="Typography and layout" data-tooltip="Typography and layout"><TextAaIcon size={19} /></button><button className={inspector === "book" ? "selected" : ""} onClick={() => setInspector("book")} aria-label="Publication details" data-tooltip="Publication details"><BookOpenTextIcon size={19} /></button><button className={inspector === "section" ? "selected" : ""} onClick={() => setInspector("section")} aria-label="Section settings" data-tooltip="Section settings"><FileTextIcon size={19} /></button><button className={inspector === "assets" ? "selected" : ""} onClick={() => setInspector("assets")} aria-label="Images and assets" data-tooltip="Images and assets"><ImageIcon size={19} /></button><button className={inspector === "export" ? "selected" : ""} onClick={() => setInspector("export")} aria-label="Export manuscript" data-tooltip="Export manuscript"><ExportIcon size={19} /></button><button className={inspector === "settings" ? "selected" : ""} onClick={() => setInspector("settings")} aria-label="Studio settings" data-tooltip="Studio settings"><GearSixIcon size={19} /></button></nav>
      </aside>}
    </div>
    {pickerOpen && <SectionPicker onClose={() => setPickerOpen(false)} onSelect={(choice) => void addSection(choice)} />}
  </main>;
}

function BookInspector({ project, onChange, onOpenAssets }: { project: WritingProject; onChange: (changes: Partial<WritingProject>) => void; onOpenAssets: () => void }) {
  return <><header><small>BOOK DETAILS</small><strong>Publication record</strong></header><section className="book-cover-record"><WritingCover project={project} className="book-cover-preview" iconSize={25} /><div><h3>Cover</h3><p>{project.coverAssetId ? "Selected from project assets" : "No cover selected"}</p><button onClick={onOpenAssets}>{project.coverAssetId ? "Change cover" : "Choose from images"}</button></div></section><section><h3>General</h3><label><span>Book title</span><input value={project.title} onChange={(event) => onChange({ title: event.target.value })} /></label><label><span>Subtitle</span><input value={project.subtitle ?? ""} onChange={(event) => onChange({ subtitle: event.target.value })} placeholder="Optional" /></label><label><span>Language</span><select value={project.language} onChange={(event) => onChange({ language: event.target.value })}><option value="en-US">English (United States)</option><option value="en-GB">English (United Kingdom)</option><option value="fr">French</option><option value="es">Spanish</option></select></label></section><CollaboratorsEditor project={project} onChange={onChange} /><section><h3>About the manuscript</h3><label><span>Description</span><textarea value={project.description ?? ""} onChange={(event) => onChange({ description: event.target.value })} placeholder="A private working description of this book" /></label></section><section><h3>Edition</h3><label><span>Publisher</span><input value={project.publisher ?? ""} onChange={(event) => onChange({ publisher: event.target.value })} placeholder="Not set" /></label><label><span>Publication date</span><input type="date" value={project.publicationDate ?? ""} onChange={(event) => onChange({ publicationDate: event.target.value })} /></label></section></>;
}

function SectionInspector({ section, sections, onChange, onDelete }: { section: WritingSection; sections: WritingSection[]; onChange: (section: WritingSection) => void; onDelete: () => void }) {
  const statusOptions: WritingSectionStatus[] = ["planned", "drafting", "revising", "complete"];
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  useEffect(() => setConfirmingDelete(false), [section.id]);
  return <><header><small>SECTION</small><strong>{section.title}</strong></header><section><h3>Identity</h3><label><span>Section title</span><input value={section.title} onChange={(event) => onChange({ ...section, title: event.target.value })} /></label><label><span>Type</span><input value={section.kind.replace(/-/g, " ")} readOnly /></label></section>{section.kind === "contents" ? <ContentsSettings sections={sections} onChange={onChange} /> : <section><h3>Progress</h3><label><span>Status</span><select value={section.status} onChange={(event) => onChange({ ...section, status: event.target.value as WritingSectionStatus })}>{statusOptions.map((status) => <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}</select></label><label><span>Word target</span><input type="number" min="0" step="100" value={section.wordTarget ?? ""} placeholder="No target" onChange={(event) => onChange({ ...section, wordTarget: event.target.value ? Number(event.target.value) : undefined })} /></label><div className="section-word-progress"><span><strong>{section.wordCount ?? 0}</strong> words</span>{section.wordTarget && <><i><b style={{ width: `${Math.min(100, ((section.wordCount ?? 0) / section.wordTarget) * 100)}%` }} /></i><small>{Math.round(((section.wordCount ?? 0) / section.wordTarget) * 100)}% of target</small></>}</div></section>}<section className="inspector-danger-zone"><h3>Section file</h3>{confirmingDelete ? <div className="section-delete-confirm"><p>Delete “{section.title}”? This cannot be undone.</p><div><button onClick={() => setConfirmingDelete(false)}>Keep section</button><button className="danger" onClick={onDelete}>Delete</button></div></div> : <button className="section-delete-button" onClick={() => setConfirmingDelete(true)}>Delete section</button>}</section></>;
}
