import { useEffect, useRef } from "react";
import { BookSearchMode, SEARCH_RESULT_LIMIT } from "./bookSearch";
import { SEMANTIC_RESULT_LIMIT } from "./semanticSearchProtocol";
import "./BookSearchPanel.css";

export type BookSearchResult = {
  id: string;
  target: string | number;
  label: string;
  pre: string;
  match: string;
  post: string;
  score?: number;
};

type Props = {
  open: boolean;
  query: string;
  mode: BookSearchMode;
  error?: string;
  status: string;
  onRetry: () => void;
  onMode: (mode: BookSearchMode) => void;
  results: BookSearchResult[];
  activeIndex: number;
  searching: boolean;
  progress: number;
  onQuery: (query: string) => void;
  onSelect: (index: number) => void;
  onClose: () => void;
};

export function BookSearchPanel({ open, query, mode, error, status, onRetry, onMode, results, activeIndex, searching, progress, onQuery, onSelect, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  function step(direction: number) {
    if (!results.length) return;
    const next = activeIndex < 0 ? (direction < 0 ? results.length - 1 : 0) : (activeIndex + direction + results.length) % results.length;
    onSelect(next);
  }

  return <aside id="book-search-panel" aria-label="Search this book" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }} inert={!open} className={`book-search-panel ${open ? "open" : ""}`} aria-hidden={!open}>
    <header>
      <label><span className="visually-hidden">Find in book</span><input ref={input} value={query} maxLength={240} aria-describedby="book-search-mode-help" onChange={(event) => onQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); step(event.shiftKey ? -1 : 1); } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }} placeholder={mode === "deep" ? "Describe the passage you remember…" : "Find a word or phrase"} /></label>
      <output>{searching ? `${Math.round(progress * 100)}%` : query.trim() ? `${results.length}` : ""}</output>
      <button onClick={() => step(-1)} disabled={!results.length} aria-label="Previous match">↑</button>
      <button onClick={() => step(1)} disabled={!results.length} aria-label="Next match">↓</button>
      <button className="book-search-close" onClick={onClose} aria-label="Close search">×</button>
    </header>
    <div className="book-search-options">
      <div role="group" aria-label="Search mode"><button aria-pressed={mode === "exact"} onClick={() => onMode("exact")}>Exact phrase</button><button aria-pressed={mode === "deep"} onClick={() => onMode("deep")}>Deep search</button></div>
      <p id="book-search-mode-help">{mode === "deep" ? "Describe a scene, idea or event. Finds possible matches by meaning, even with different words. Best for English books." : "Find the same words in the same order. Capital letters and accents don’t matter."}</p>
      {mode === "deep" && <small>First use downloads a ~24 MB search model. Your book stays on this device.</small>}
    </div>
    <div className={`book-search-results ${mode === "deep" ? "semantic-results" : ""}`} aria-busy={searching}>
      {error && <div className="book-search-error" role="alert"><p>{error}</p><button onClick={onRetry}>Try again</button></div>}
      {!query.trim() ? <p>{mode === "deep" ? "Describe what happened, the idea discussed, or the scene you remember." : "Type a word or phrase to search this book."}</p> : query.trim().length < 2 ? <p>Type one more character to search.</p> : searching && !results.length ? <p>{status}</p> : !searching && !results.length && !error ? <p>{mode === "deep" ? "No close matches. Try describing the scene or idea in another way." : "No matches. Try Deep search if you only remember part of the wording."}</p> : results.map((result, index) => <button key={result.id} aria-current={index === activeIndex ? "true" : undefined} className={index === activeIndex ? "active" : ""} onClick={() => onSelect(index)}><small>{result.label}{mode === "deep" ? " · Possible match" : ""}</small><span>{result.pre}<mark>{result.match}</mark>{result.post}</span></button>)}
    </div>
    <footer role="status">{searching ? status : error ? "Search incomplete." : query.trim().length >= 2 ? `${results.length === (mode === "deep" ? SEMANTIC_RESULT_LIMIT : SEARCH_RESULT_LIMIT) ? mode === "deep" ? "Showing the best " : "Showing the first " : ""}${results.length} ${results.length === 1 ? "passage" : "passages"}${mode === "deep" && results.length ? " · Best matches first" : ""}` : "Search stays on this device."}</footer>
  </aside>;
}
