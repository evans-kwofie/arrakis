import { FormEvent, useEffect, useRef, useState } from "react";
import { DictionaryEntry, dictionaryTerm, lookupWord } from "./dictionary";
import "./DictionaryPanel.css";

type Props = { open: boolean; word: string; onClose: () => void; onSearch: (word: string) => void };
type LookupState = { status: "idle" | "loading" | "ready" | "error"; entry?: DictionaryEntry; message?: string };

export function DictionaryPanel({ open, word, onClose, onSearch }: Props) {
  const [state, setState] = useState<LookupState>({ status: "idle" });
  const [draft, setDraft] = useState(word);
  const [lookupVersion, setLookupVersion] = useState(0);
  const audio = useRef<HTMLAudioElement | undefined>(undefined);

  useEffect(() => { setDraft(word); }, [word]);
  useEffect(() => () => audio.current?.pause(), []);
  useEffect(() => { if (!open) audio.current?.pause(); }, [open]);
  useEffect(() => {
    if (!open || !word) return;
    const controller = new AbortController();
    setState({ status: "loading" });
    lookupWord(word, controller.signal).then((entry) => setState({ status: "ready", entry })).catch((error: unknown) => {
      if ((error as DOMException)?.name === "AbortError") return;
      const offline = !navigator.onLine;
      const missing = (error as Error)?.message === "not-found";
      setState({ status: "error", message: offline ? "You’re offline. Reconnect to look up this word." : missing ? `No definition was found for “${word}”.` : "The dictionary could not be reached. Try again shortly." });
    });
    return () => controller.abort();
  }, [lookupVersion, open, word]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const term = dictionaryTerm(draft);
    if (!term) return setState({ status: "error", message: "Enter a single word to look up." });
    if (term.toLocaleLowerCase() === word.toLocaleLowerCase()) setLookupVersion((value) => value + 1);
    else onSearch(term);
  }

  function pronounce(url: string) {
    audio.current?.pause();
    audio.current = new Audio(url);
    void audio.current.play();
  }

  return <aside className={`reader-panel dictionary-panel ${open ? "open" : ""}`} aria-label="Dictionary">
    <header><div><small>DICTIONARY</small><strong>Look up a word</strong></div><button onClick={onClose}>Done</button></header>
    <form onSubmit={submit}><input value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Word to define" spellCheck={false} /><button type="submit">Define</button></form>
    <div className="dictionary-results" aria-live="polite">
      {state.status === "loading" && <div className="dictionary-loading"><i /><span>Looking up <strong>{word}</strong></span></div>}
      {state.status === "error" && <div className="dictionary-empty"><span aria-hidden="true">Aa</span><p>{state.message}</p></div>}
      {state.status === "ready" && state.entry && <DictionaryResult entry={state.entry} onPronounce={pronounce} />}
    </div>
    <footer>Definitions provided by Free Dictionary API.</footer>
  </aside>;
}

function DictionaryResult({ entry, onPronounce }: { entry: DictionaryEntry; onPronounce: (url: string) => void }) {
  return <article className="dictionary-entry">
    <div className="dictionary-word"><span><h2>{entry.word}</h2>{entry.phonetic && <p>{entry.phonetic}</p>}</span>{entry.audio && <button onClick={() => onPronounce(entry.audio!)} aria-label={`Hear ${entry.word} pronounced`}><i aria-hidden="true">◖</i> Hear it</button>}</div>
    {entry.meanings.map((meaning, meaningIndex) => <section key={`${meaning.partOfSpeech}-${meaningIndex}`}>
      <h3><span>{meaning.partOfSpeech}</span><i /></h3>
      <ol>{meaning.definitions.map((definition, index) => <li key={`${definition.definition}-${index}`}><p>{definition.definition}</p>{definition.example && <q>{definition.example}</q>}{definition.synonyms.length > 0 && <small><b>Similar</b> {definition.synonyms.join(" · ")}</small>}</li>)}</ol>
    </section>)}
  </article>;
}
