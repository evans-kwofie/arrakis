import { useMemo, useState } from "react";
import { modifierLabel } from "../ui/platform";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/icons/ArrowRight";
import { NotePencilIcon } from "@phosphor-icons/react/dist/icons/NotePencil";
import { QuotesIcon } from "@phosphor-icons/react/dist/icons/Quotes";
import { ArticleIcon } from "@phosphor-icons/react/dist/icons/Article";
import { listBookAnnotations, ReaderMark, updateBookAnnotation } from "../data/annotations";
import { BookRecord } from "../types/book";
import "./HighlightsPage.css";
import { PostComposer } from "./PostComposer";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";

type KindFilter = "all" | ReaderMark["kind"];
type LibraryAnnotation = ReaderMark & { book: BookRecord };

export function HighlightsPage({ books, onOpen }: { books: BookRecord[]; onOpen: (book: BookRecord, location: string) => void }) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [bookId, setBookId] = useState("all");
  const [query, setQuery] = useState("");
  const [annotationRevision, setAnnotationRevision] = useState(0);
  const [composing, setComposing] = useState(false);
  const annotations = useMemo(() => books
    .flatMap((book) => listBookAnnotations(book.id).map((mark) => ({ ...mark, book })))
    .sort((a, b) => b.createdAt - a.createdAt), [annotationRevision, books]);
  const highlightedBooks = useMemo(() => books.filter((book) => annotations.some((mark) => mark.book.id === book.id)), [annotations, books]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return annotations.filter((mark) => {
      if (kind !== "all" && mark.kind !== kind) return false;
      if (bookId !== "all" && mark.book.id !== bookId) return false;
      return !needle || `${mark.excerpt} ${mark.note ?? ""} ${mark.chapter} ${mark.book.title} ${mark.book.author}`.toLocaleLowerCase().includes(needle);
    });
  }, [annotations, bookId, kind, query]);
  const highlightCount = annotations.filter((mark) => mark.kind === "highlight").length;
  const noteCount = annotations.length - highlightCount;

  if (!annotations.length) return <EmptyHighlights />;
  if (composing) return <PostComposer annotations={annotations} onClose={() => setComposing(false)} />;

  return <section className="highlights-page">
    <div className="annotation-overview"><div><strong>{annotations.length}</strong><span>saved passages</span></div><i /><div><strong>{highlightedBooks.length}</strong><span>{highlightedBooks.length === 1 ? "book" : "books"}</span></div><div className="annotation-writing-invite"><p>Your marginalia, gathered in one place. Every passage remains connected to its source.</p><Button variant="secondary" onClick={() => setComposing(true)}><ArticleIcon size={14} weight="light" /> Shape into a post</Button></div></div>
    <div className="annotation-toolbar">
      <div className="annotation-kinds" aria-label="Annotation type"><button className={kind === "all" ? "selected" : ""} onClick={() => setKind("all")}>All <b>{annotations.length}</b></button><button className={kind === "highlight" ? "selected" : ""} onClick={() => setKind("highlight")}>Highlights <b>{highlightCount}</b></button><button className={kind === "note" ? "selected" : ""} onClick={() => setKind("note")}>Notes <b>{noteCount}</b></button></div>
      <div className="annotation-filters"><label><span>Search annotations</span><input placeholder=" " value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search annotations" /></label><Select ariaLabel="Filter annotations by book" value={bookId} options={[{ value: "all", label: "All books" }, ...highlightedBooks.map((book) => ({ value: book.id, label: book.title }))]} onChange={setBookId} /></div>
    </div>
    {filtered.length ? <div className="annotation-ledger">{filtered.map((mark, index) => <AnnotationEntry key={`${mark.book.id}-${mark.id}`} index={index + 1} mark={mark} onOpen={() => onOpen(mark.book, mark.value)} onUpdateNote={(note) => { updateBookAnnotation(mark.book.id, mark.id, { note }); setAnnotationRevision((revision) => revision + 1); }} />)}</div> : <div className="annotations-empty-filter"><QuotesIcon size={24} weight="light" /><strong>No matching passages</strong><span>Try another search or filter.</span></div>}
  </section>;
}

function AnnotationEntry({ index, mark, onOpen, onUpdateNote }: { index: number; mark: LibraryAnnotation; onOpen: () => void; onUpdateNote: (note: string) => void }) {
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(mark.note ?? "");
  const percent = mark.progress == null ? undefined : Math.round(mark.progress * 100);
  function cancelNoteEdit() {
    setNoteDraft(mark.note ?? "");
    setEditingNote(false);
  }
  function saveNoteEdit() {
    const note = noteDraft.trim();
    if (!note) return;
    onUpdateNote(note);
    setNoteDraft(note);
    setEditingNote(false);
  }
  return <article className={`annotation-entry annotation-entry-${mark.kind}`} style={{ "--mark-color": mark.color ?? "#9c8d6c" } as React.CSSProperties}>
    <div className="annotation-index" aria-hidden="true"><span>{String(index).padStart(2, "0")}</span><i /></div>
    <div className="annotation-entry-body">
      <header><span className="annotation-kind-icon">{mark.kind === "note" ? <NotePencilIcon size={16} weight="duotone" /> : <QuotesIcon size={16} weight="duotone" />}</span><div><strong>{mark.book.title}</strong><small>{mark.chapter || mark.book.author}{percent != null && ` · ${percent}%`}</small></div><time>{new Date(mark.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time></header>
      {mark.excerpt && <blockquote><span>{mark.excerpt}</span></blockquote>}
      {mark.note && <div className={`annotation-attached-note ${editingNote ? "editing" : ""}`}><NotePencilIcon size={15} weight="light" />{editingNote ? <div className="inline-note-editor"><textarea autoFocus value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") cancelNoteEdit(); if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) saveNoteEdit(); }} aria-label="Edit note" /><div><span>{modifierLabel} Enter to save</span><button onClick={cancelNoteEdit}>Cancel</button><button onClick={saveNoteEdit} disabled={!noteDraft.trim()}>Save</button></div></div> : <button className="inline-note-value" onClick={() => setEditingNote(true)}><span>{mark.note}</span><small>Edit note</small></button>}</div>}
      <footer><span>{mark.kind === "note" ? "Note" : "Highlight"}</span><button onClick={onOpen}>Return to passage <ArrowRightIcon size={12} weight="bold" /></button></footer>
    </div>
  </article>;
}

function EmptyHighlights() {
  return <div className="empty-highlights"><div className="empty-highlights-mark" aria-hidden="true"><QuotesIcon size={38} weight="duotone" /><i /></div><h2>Your passages will gather here</h2><p>Highlight a line or leave a note while reading. It will remain linked to the exact place in the book.</p></div>;
}
