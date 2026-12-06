import { FormEvent, useState } from "react";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { collaboratorName, collaboratorRoleGroups, collaboratorRoleLabel, primaryCredit, projectCollaborators } from "./collaborators";
import { WritingCollaborator, WritingCollaboratorRole, WritingProject } from "./types";
import "./CollaboratorsEditor.css";

type Props = { project: WritingProject; onChange: (changes: Partial<WritingProject>) => void };

const emptyCollaborator = (role: WritingCollaboratorRole): WritingCollaborator => ({ id: crypto.randomUUID(), role, firstName: "", lastName: "" });

export function CollaboratorsEditor({ project, onChange }: Props) {
  const collaborators = projectCollaborators(project);
  const [draft, setDraft] = useState<WritingCollaborator>();

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft?.firstName.trim() && !draft?.lastName.trim()) return;
    let next = collaborators.some((item) => item.id === draft.id)
      ? collaborators.map((item) => item.id === draft.id ? draft : item)
      : [...collaborators, draft];
    if (draft.role === "primary-author") next = next.map((item) => item.id !== draft.id && item.role === "primary-author" ? { ...item, role: "co-author" } : item);
    onChange({ collaborators: next, author: collaboratorName(primaryCredit(next)) });
    setDraft(undefined);
  }

  function remove() {
    if (!draft) return;
    const next = collaborators.filter((item) => item.id !== draft.id);
    onChange({ collaborators: next, author: collaboratorName(primaryCredit(next)) });
    setDraft(undefined);
  }

  return <section className="collaborators-section">
    <header><div><h3>Collaborators</h3><p>Everyone credited in this edition.</p></div><button onClick={() => setDraft(emptyCollaborator(collaborators.length ? "co-author" : "primary-author"))} aria-label="Add collaborator"><PlusIcon size={14} /></button></header>
    {collaborators.length ? <div className="collaborator-list">{collaborators.map((collaborator) => <button key={collaborator.id} onClick={() => setDraft({ ...collaborator })}><span>{collaboratorName(collaborator).slice(0, 1).toUpperCase()}</span><div><strong>{collaboratorName(collaborator)}</strong><small>{collaboratorRoleLabel(collaborator.role)}</small></div><i>›</i></button>)}</div> : <button className="collaborator-empty" onClick={() => setDraft(emptyCollaborator("primary-author"))}>Add the people behind this book</button>}
    {draft && <div className="collaborator-modal-shell" onMouseDown={(event) => { if (event.target === event.currentTarget) setDraft(undefined); }}><form className="collaborator-modal" onSubmit={save}><header><div><small>PUBLICATION CREDIT</small><h2>{collaborators.some((item) => item.id === draft.id) ? "Edit collaborator" : "New collaborator"}</h2></div><button type="button" onClick={() => setDraft(undefined)} aria-label="Close">×</button></header><div className="collaborator-fields"><label><span>Role</span><select value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value as WritingCollaboratorRole })}>{collaboratorRoleGroups.map((group) => <optgroup key={group.label} label={group.label}>{group.roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</optgroup>)}</select></label><label><span>First name</span><input autoFocus value={draft.firstName} onChange={(event) => setDraft({ ...draft, firstName: event.target.value })} /></label><label><span>Middle name</span><input value={draft.middleName ?? ""} onChange={(event) => setDraft({ ...draft, middleName: event.target.value || undefined })} /></label><label><span>Last name</span><input value={draft.lastName} onChange={(event) => setDraft({ ...draft, lastName: event.target.value })} /></label></div><footer>{collaborators.some((item) => item.id === draft.id) && <button className="remove" type="button" onClick={remove}>Remove</button>}<button type="button" onClick={() => setDraft(undefined)}>Cancel</button><button className="primary" type="submit">Save collaborator</button></footer></form></div>}
  </section>;
}
