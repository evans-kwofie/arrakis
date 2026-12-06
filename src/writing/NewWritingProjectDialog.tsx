import { FormEvent, useState } from "react";
import { WritingTemplate } from "./types";

type Props = {
  onClose: () => void;
  onCreate: (input: { title: string; author: string; template: WritingTemplate }) => Promise<void>;
};

const templates: Array<{ id: WritingTemplate; name: string; description: string }> = [
  { id: "fiction", name: "Fiction", description: "Starts with Chapter One. Add parts, chapters and scenes as the story grows." },
  { id: "nonfiction", name: "Non-fiction", description: "Starts with an introduction, ready for chapters, notes and supporting matter." },
  { id: "poetry", name: "Poetry", description: "Starts with an untitled poem. Build a collection poem by poem or divide it into parts." },
  { id: "custom", name: "Custom", description: "Starts with one neutral section and makes no assumptions about the book’s structure." },
];

export function NewWritingProjectDialog({ onClose, onCreate }: Props) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [template, setTemplate] = useState<WritingTemplate>("fiction");
  const [creating, setCreating] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    try { await onCreate({ title, author, template }); }
    finally { setCreating(false); }
  }

  return <div className="writing-modal-shell" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="new-writing-project" onSubmit={submit}>
      <header><div><small>NEW PROJECT</small><h2>Begin a book</h2><p>Only the essentials. Everything else can take shape inside the studio.</p></div><button type="button" onClick={onClose} aria-label="Close">×</button></header>
      <label><span>Working title</span><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Untitled Book" /></label>
      <label><span>Primary author</span><input value={author} onChange={(event) => setAuthor(event.target.value)} placeholder="Your name" /></label>
      <fieldset><legend>Starting structure</legend><div>{templates.map((item) => <button type="button" key={item.id} className={template === item.id ? "selected" : ""} onClick={() => setTemplate(item.id)}><i aria-hidden="true" /><span><strong>{item.name}</strong><small>{item.description}</small></span></button>)}</div></fieldset>
      <footer><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={creating} type="submit">{creating ? "Creating…" : "Create project"}</button></footer>
    </form>
  </div>;
}
