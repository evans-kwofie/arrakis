import { useEffect, useRef } from "react";
import "./BookSearchPanel.css";

export type BookSearchResult = {
  id: string;
  target: string | number;
  label: string;
  pre: string;
  match: string;
  post: string;
};

type Props = {
  open: boolean;
  query: string;
  results: BookSearchResult[];
  activeIndex: number;
  searching: boolean;
  progress: number;
  onQuery: (query: string) => void;
  onSelect: (index: number) => void;
  onClose: () => void;
};

export function BookSearchPanel({ open, query, results, activeIndex, searching, progress, onQuery, onSelect, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
  }, [open]);

  function step(direction: number) {
    if (!results.length) return;
    const next = activeIndex < 0 ? 0 : (activeIndex + direction + results.length) % results.length;
    onSelect(next);
  }

  return <aside className={`book-search-panel ${open ? "open" : ""}`} aria-hidden={!open}>
    <header>
      <label><span className="visually-hidden">Find in book</span><input ref={input} value={query} onChange={(event) => onQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); step(event.shiftKey ? -1 : 1); } else if (event.key === "Escape") { event.preventDefault(); onClose(); } }} placeholder="Find in this book" /></label>
      <output>{searching ? `${Math.round(progress * 100)}%` : query.trim() ? `${results.length}` : ""}</output>
      <button onClick={() => step(-1)} disabled={!results.length} aria-label="Previous match">↑</button>
      <button onClick={() => step(1)} disabled={!results.length} aria-label="Next match">↓</button>
      <button className="book-search-close" onClick={onClose} aria-label="Close search">×</button>
    </header>
    <div className="book-search-results">
      {!query.trim() ? <p>Type a word or phrase to search this book.</p> : query.trim().length < 2 ? <p>Type one more character to search.</p> : searching && !results.length ? <p>Searching the book…</p> : !searching && !results.length ? <p>No matches found.</p> : results.map((result, index) => <button key={result.id} className={index === activeIndex ? "active" : ""} onClick={() => onSelect(index)}><small>{result.label}</small><span>{result.pre}<mark>{result.match}</mark>{result.post}</span></button>)}
    </div>
  </aside>;
}
