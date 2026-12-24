import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/icons/ArrowLeft";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/icons/BookOpenText";
import { HardDriveIcon } from "@phosphor-icons/react/dist/icons/HardDrive";
import { TrashIcon } from "@phosphor-icons/react/dist/icons/Trash";
import { Button } from "../ui/Button";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { chooseWritingProjectsPath, createWritingProject, deleteWritingProject, listWritingProjects, writingProjectsPath } from "../data/writingProjects";
import { WritingProject } from "./types";
import { NewWritingProjectDialog } from "./NewWritingProjectDialog";
import { WritingCover } from "./WritingCover";
import "./WritingDesk.css";

type Props = { onBack: () => void; onOpen: (projectId: string) => void };

export function WritingProjects({ onBack, onOpen }: Props) {
  const [projects, setProjects] = useState<WritingProject[]>([]);
  const [storagePath, setStoragePath] = useState("");
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<WritingProject>();
  const newProjectButton = useRef<HTMLButtonElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const [locationError, setLocationError] = useState("");

  useEffect(() => {
    Promise.all([listWritingProjects(), writingProjectsPath()])
      .then(([items, path]) => { setProjects(items); setStoragePath(path); })
      .finally(() => setLoading(false));
  }, []);

  async function create(input: Parameters<typeof createWritingProject>[0]) {
    const project = await createWritingProject(input);
    setProjects((current) => [project, ...current]);
    setCreating(false);
    onOpen(project.id);
  }

  async function chooseLocation() {
    setLocationError("");
    try {
      const path = await chooseWritingProjectsPath();
      if (!path) return;
      setStoragePath(path);
      setProjects(await listWritingProjects());
    } catch (error) {
      setLocationError(error instanceof Error ? error.message : String(error));
    }
  }

  return <main className="writing-projects-page">
    <header className="writing-projects-header"><button onClick={onBack}><ArrowLeftIcon size={17} /> Library</button><div><small>ARRAKIS</small><strong>Writing Desk</strong></div><button ref={newProjectButton} className="new-project-button" onClick={() => setCreating(true)}><PlusIcon size={15} /> New project</button></header>
    <section className="writing-projects-intro"><div><h1>Your manuscripts</h1><p>A private workspace for taking a book from its first sentence to its final edition.</p></div><button className="writing-local-note" title={storagePath} onClick={() => void chooseLocation()}><HardDriveIcon size={19} weight="duotone" /><span><strong>Project location</strong><small>{storagePath || "Preparing local storage…"}</small></span><em>Change</em></button></section>
    {locationError && <div className="writing-location-error" role="alert">Could not change the project location. {locationError}</div>}
    {loading ? <div className="writing-projects-loading">Opening your desk…</div> : projects.length ? <section className="writing-project-list">{projects.map((project) => <div className="writing-project-row" key={project.id}><button className="writing-project-open" onClick={() => onOpen(project.id)}><WritingCover project={project} className="writing-project-mark" iconSize={24} /><span className="writing-project-copy"><strong>{project.title}</strong><small>{project.author || "Author not set"}</small><em>{project.sections.length} {project.sections.length === 1 ? "section" : "sections"}</em></span><time>{new Date(project.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time><i>→</i></button><button className="writing-project-delete" aria-label={`Delete ${project.title}`} title="Delete manuscript" onClick={(event) => { deleteTrigger.current = event.currentTarget; setDeleting(project); }}><TrashIcon size={17} /></button></div>)}</section> : <section className="writing-projects-empty"><span><BookOpenTextIcon size={32} weight="light" /></span><h2>The first page is waiting</h2><p>Create a project and Arrakis will keep every section, revision, and asset together on your drive.</p><button onClick={() => setCreating(true)}><PlusIcon size={15} /> Begin a book</button></section>}
    {deleting && <DeleteWritingProjectDialog project={deleting} onClose={() => { setDeleting(undefined); requestAnimationFrame(() => deleteTrigger.current?.focus()); }} onDelete={async () => {
      await deleteWritingProject(deleting.id);
      setProjects((current) => current.filter((project) => project.id !== deleting.id));
      setDeleting(undefined);
      requestAnimationFrame(() => newProjectButton.current?.focus());
    }} />}
    {creating && <NewWritingProjectDialog onClose={() => setCreating(false)} onCreate={create} />}
  </main>;
}

function DeleteWritingProjectDialog({ project, onClose, onDelete }: { project: WritingProject; onClose: () => void; onDelete: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function confirm() {
    if (busy) return;
    setBusy(true); setError("");
    try { await onDelete(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); setBusy(false); }
  }
  return <dialog ref={dialog} className="writing-delete-dialog" aria-labelledby="delete-manuscript-title" aria-describedby="delete-manuscript-description" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="delete-manuscript-title">Delete “{project.title}”?</h2>
    <p id="delete-manuscript-description">This permanently deletes this manuscript’s project folder, including its chapters, images, fonts, and any exports or snapshots stored inside it. Files saved elsewhere are kept. This cannot be undone.</p>
    {error && <p role="alert">Could not delete the manuscript. {error}</p>}
    <footer><Button autoFocus disabled={busy} onClick={onClose}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void confirm()}>{busy ? "Deleting…" : "Delete manuscript"}</Button></footer>
  </dialog>;
}
