import { FormEvent, useEffect, useRef, useState } from "react";
import { BookCollection } from "../types/book";
import { Button } from "../ui/Button";
import "./CollectionCreator.css";

export type NewCollection = { name: string; description: string; color: string };

const COLORS = ["#b77952", "#c39a5f", "#768b6d", "#5f8190", "#74799a", "#947084"];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: NewCollection) => Promise<BookCollection>;
  onCreated: (collection: BookCollection) => void;
};

export function CollectionCreator({ open, onOpenChange, onCreate, onCreated }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(COLORS[0]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("pointerdown", closeOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function close() {
    onOpenChange(false);
    setTitle("");
    setDescription("");
    setColor(COLORS[0]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    const collection = await onCreate({ name: title, description, color });
    close();
    onCreated(collection);
  }

  return <div className="collection-section-head" ref={root}>
    <small>COLLECTIONS</small>
    <button className="collection-add" onClick={() => onOpenChange(!open)} aria-label="Create collection" aria-expanded={open}><span aria-hidden="true" /></button>
    {open && <form className="collection-form" onSubmit={submit}>
      <label><span>TITLE</span><input autoFocus maxLength={40} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Strange futures" aria-label="Collection title" /></label>
      <label><span>DESCRIPTION</span><textarea maxLength={160} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What belongs in this collection?" aria-label="Collection description" /></label>
      <fieldset><legend>COLOR</legend><div>{COLORS.map((swatch) => <button key={swatch} type="button" className={color === swatch ? "selected" : ""} style={{ "--swatch": swatch } as React.CSSProperties} onClick={() => setColor(swatch)} aria-label={`Choose ${swatch} collection color`} />)}</div></fieldset>
      <footer><Button variant="ghost" size="small" onClick={close}>Cancel</Button><Button variant="primary" size="small" type="submit" disabled={!title.trim()}>Create collection</Button></footer>
    </form>}
  </div>;
}
