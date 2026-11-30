import { useEffect, useMemo, useState } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/icons/ArrowLeft";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import { CopyIcon } from "@phosphor-icons/react/dist/icons/Copy";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/icons/DownloadSimple";
import { NotePencilIcon } from "@phosphor-icons/react/dist/icons/NotePencil";
import { loadPostDraft, savePostDraft } from "../data/postDraft";
import { ReaderMark } from "../data/annotations";
import { BookRecord } from "../types/book";
import { Button } from "../ui/Button";
import "./PostComposer.css";

export type PostSource = ReaderMark & { book: BookRecord };

type Props = { annotations: PostSource[]; onClose: () => void };

const sourceId = (source: PostSource) => `${source.book.id}:${source.id}`;

function suggestedTitle(sources: PostSource[]) {
  const titles = [...new Set(sources.map((source) => source.book.title))];
  return titles.length === 1 ? `Notes on ${titles[0]}` : "Notes from my reading";
}

function assembleDraft(sources: PostSource[]) {
  const ordered = [...sources].sort((a, b) => a.book.title.localeCompare(b.book.title) || (a.progress ?? 0) - (b.progress ?? 0) || a.createdAt - b.createdAt);
  const multipleBooks = new Set(ordered.map((source) => source.book.id)).size > 1;
  let previousBook = "";
  let previousChapter = "";
  const paragraphs: string[] = [];
  for (const source of ordered) {
    if (multipleBooks && source.book.id !== previousBook) {
      paragraphs.push(`## ${source.book.title}`);
      previousBook = source.book.id;
      previousChapter = "";
    }
    if (source.chapter && source.chapter !== previousChapter) {
      paragraphs.push(`### ${source.chapter}`);
      previousChapter = source.chapter;
    }
    if (source.note?.trim()) paragraphs.push(source.note.trim());
    if (source.excerpt.trim()) paragraphs.push(`> ${source.excerpt.trim().replace(/\n/g, "\n> ")}`);
  }
  return paragraphs.join("\n\n");
}

export function PostComposer({ annotations, onClose }: Props) {
  const stored = useMemo(loadPostDraft, []);
  const availableIds = useMemo(() => new Set(annotations.map(sourceId)), [annotations]);
  const initialIds = stored?.selectedSourceIds.filter((id) => availableIds.has(id));
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialIds?.length ? initialIds : annotations.map(sourceId)));
  const selected = useMemo(() => annotations.filter((source) => selectedIds.has(sourceId(source))), [annotations, selectedIds]);
  const [title, setTitle] = useState(stored?.title || suggestedTitle(selected));
  const [body, setBody] = useState(stored?.body || assembleDraft(selected));
  const [savedAt, setSavedAt] = useState(stored?.updatedAt ?? Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const updatedAt = Date.now();
      savePostDraft({ title, body, selectedSourceIds: [...selectedIds], updatedAt });
      setSavedAt(updatedAt);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [body, selectedIds, title]);

  function toggleSource(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function rebuildDraft() {
    setBody(assembleDraft(selected));
    if (!title.trim()) setTitle(suggestedTitle(selected));
  }

  async function copyDraft() {
    await navigator.clipboard.writeText(`# ${title.trim()}\n\n${body.trim()}`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  function downloadDraft() {
    const blob = new Blob([`# ${title.trim()}\n\n${body.trim()}\n`], { type: "text/markdown;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = `${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "reading-notes"}.md`;
    anchor.click();
    URL.revokeObjectURL(href);
  }

  return <section className="post-composer">
    <header className="post-composer-header">
      <Button variant="ghost" size="small" className="post-composer-back" onClick={onClose}><ArrowLeftIcon size={14} /> Marginalia</Button>
      <div><small>WRITING DESK</small><strong>Shape your notes</strong></div>
      <span>Saved locally · {new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
    </header>
    <div className="post-composer-layout">
      <aside className="post-sources">
        <header><div><small>SOURCES</small><strong>{selected.length} selected</strong></div><Button variant="ghost" size="small" onClick={() => setSelectedIds(new Set(selected.length === annotations.length ? [] : annotations.map(sourceId)))}>{selected.length === annotations.length ? "Clear" : "Select all"}</Button></header>
        <div className="post-source-list">{annotations.map((source) => {
          const id = sourceId(source);
          const chosen = selectedIds.has(id);
          return <button key={id} className={chosen ? "selected" : ""} onClick={() => toggleSource(id)}><i>{chosen && <CheckIcon size={10} weight="bold" />}</i><span><strong>{source.book.title}</strong><small>{source.chapter || source.book.author}</small><p>{source.note || source.excerpt}</p></span></button>;
        })}</div>
        <div className="post-rebuild-wrap"><Button variant="secondary" className="post-rebuild" onClick={rebuildDraft} disabled={!selected.length}>Replace draft with selection</Button><small>Rewrites the editor using the checked passages.</small></div>
      </aside>
      <article className="post-editor">
        <div className="post-editor-paper">
          <label><span>Title</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give this piece a title" /></label>
          <label className="post-body-field"><span>Draft</span><textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Your selected notes will become the beginning of a draft…" /></label>
          <footer><span><NotePencilIcon size={13} /> Markdown supported</span><div><Button variant="secondary" size="small" onClick={copyDraft} disabled={!title.trim() || !body.trim()}>{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}{copied ? "Copied" : "Copy"}</Button><Button variant="secondary" size="small" onClick={downloadDraft} disabled={!title.trim() || !body.trim()}><DownloadSimpleIcon size={13} /> Export .md</Button></div></footer>
        </div>
      </article>
    </div>
  </section>;
}
