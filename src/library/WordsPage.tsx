import { useEffect, useMemo, useState } from "react";
import { BookRecord } from "../types/book";
import { listSavedWords, removeSavedWord, SAVED_WORDS_CHANGE_EVENT, SavedWord, updateSavedWord } from "../data/savedWords";
import "./WordsPage.css";
import "./WordsPageTypography.css";
import "./WordsPageCompact.css";

type Filter = "all" | "learning" | "learned";
type Props = { books: BookRecord[]; onOpen: (book: BookRecord, location?: string) => void };

export function WordsPage({ books, onOpen }: Props) {
  const [words, setWords] = useState(listSavedWords);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string>();
  useEffect(() => {
    const refresh = () => setWords(listSavedWords());
    window.addEventListener(SAVED_WORDS_CHANGE_EVENT, refresh);
    return () => window.removeEventListener(SAVED_WORDS_CHANGE_EVENT, refresh);
  }, []);
  const shown = useMemo(() => words.filter((item) => {
    if (filter === "learning" && item.learnedAt) return false;
    if (filter === "learned" && !item.learnedAt) return false;
    const needle = query.trim().toLocaleLowerCase();
    return !needle || `${item.word} ${item.definition} ${item.bookTitle}`.toLocaleLowerCase().includes(needle);
  }), [filter, query, words]);

  return <section className="words-page">
    <header><div className="words-tabs">{(["all", "learning", "learned"] as Filter[]).map((item) => <button key={item} className={filter === item ? "selected" : ""} onClick={() => setFilter(item)}>{item[0].toUpperCase() + item.slice(1)} <span>{item === "all" ? words.length : item === "learned" ? words.filter((word) => word.learnedAt).length : words.filter((word) => !word.learnedAt).length}</span></button>)}</div><label><span>Search saved words</span><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search saved words" /></label></header>
    {shown.length ? <div className="word-ledger">{shown.map((word, index) => <WordEntry key={word.id} word={word} index={index + 1} book={books.find((book) => book.id === word.bookId)} expanded={expandedId === word.id} onToggle={() => setExpandedId((current) => current === word.id ? undefined : word.id)} onOpen={onOpen} />)}</div> : <div className="words-empty"><span aria-hidden="true">Aa</span><h2>{words.length ? "No matching words" : "Your words will gather here"}</h2><p>{words.length ? "Try another search or view." : "Define a word while reading, then save it with its place in the book."}</p></div>}
  </section>;
}

function WordEntry({ word, index, book, expanded, onToggle, onOpen }: { word: SavedWord; index: number; book?: BookRecord; expanded: boolean; onToggle: () => void; onOpen: (book: BookRecord, location?: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(word.note ?? "");
  function saveNote() { updateSavedWord(word.id, { note: note.trim() || undefined }); setEditing(false); }
  return <article className={`word-entry ${word.learnedAt ? "learned" : ""}`}>
    <div className="word-index">{String(index).padStart(2, "0")}</div>
    <div className="word-body"><button className="word-summary" type="button" aria-expanded={expanded} onClick={onToggle}><span className="word-summary-term"><span><h2>{word.word}</h2>{word.phonetic && <em>{word.phonetic}</em>}</span><small>{word.partOfSpeech ?? "Definition"}</small></span><span className="word-summary-source"><span>{word.bookTitle}</span><time>{new Date(word.savedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time></span><i aria-hidden="true">⌄</i></button>
      {expanded && <div className="word-details"><p>{word.definition}</p>
        {editing ? <div className="word-note-editor"><textarea value={note} onChange={(event) => setNote(event.target.value)} autoFocus placeholder="What do you want to remember about this word?" /><div><button onClick={() => { setNote(word.note ?? ""); setEditing(false); }}>Cancel</button><button onClick={saveNote}>Save note</button></div></div> : word.note ? <button className="word-note" onClick={() => setEditing(true)}>{word.note}</button> : <button className="word-add-note" onClick={() => setEditing(true)}>Add a note</button>}
        <footer><span>From <strong>{word.bookTitle}</strong>{word.chapter && ` · ${word.chapter}`}</span><div><button onClick={() => updateSavedWord(word.id, { learnedAt: word.learnedAt ? undefined : Date.now() })}>{word.learnedAt ? "Still learning" : "Mark learned"}</button>{book && <button onClick={() => onOpen(book, word.location)}>Return to passage →</button>}<button className="word-remove" onClick={() => removeSavedWord(word.id)}>Remove</button></div></footer>
      </div>}
    </div>
  </article>;
}
