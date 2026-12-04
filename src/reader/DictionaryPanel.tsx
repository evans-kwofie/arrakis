import { FormEvent, useEffect, useState } from "react";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { SpeakerHighIcon } from "@phosphor-icons/react/dist/icons/SpeakerHigh";
import { BookRecord } from "../types/book";
import { findSavedWord, saveWord } from "../data/savedWords";
import { DictionaryEntry, dictionaryTerm, lookupWord } from "./dictionary";
import "./DictionaryPanel.css";

export type DictionaryContext = { location: string; chapter: string; progress?: number };
type Props = { open: boolean; word: string; book: BookRecord; context: DictionaryContext; onClose: () => void; onSearch: (word: string) => void; onSaved?: (message: string) => void };
type LookupState = { status: "idle" | "loading" | "ready" | "error"; entry?: DictionaryEntry; message?: string };

export function DictionaryPanel({ open, word, book, context, onClose, onSearch, onSaved }: Props) {
  const [state, setState] = useState<LookupState>({ status: "idle" });
  const [draft, setDraft] = useState(word);
  const [lookupVersion, setLookupVersion] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => { setDraft(word); }, [word]);
  useEffect(() => {
    setSaved(Boolean(word && context.location && findSavedWord(word, book.id, context.location)));
  }, [book.id, context.location, word]);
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

  function pronounce(term: string) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(term);
    utterance.lang = "en-US";
    const voices = window.speechSynthesis.getVoices();
    utterance.voice = voices.find((voice) => voice.localService && /^en\b/i.test(voice.lang))
      ?? voices.find((voice) => /^en\b/i.test(voice.lang))
      ?? null;
    window.speechSynthesis.speak(utterance);
  }

  function keepWord(entry: DictionaryEntry) {
    const meaning = entry.meanings[0];
    const definition = meaning?.definitions[0]?.definition;
    if (!definition || !context.location) return;
    saveWord({
      word: entry.word,
      phonetic: entry.phonetic,
      partOfSpeech: meaning.partOfSpeech,
      definition,
      bookId: book.id,
      bookTitle: book.title,
      location: context.location,
      chapter: context.chapter,
      progress: context.progress,
    });
    setSaved(true);
    onSaved?.(`“${entry.word}” added to your words`);
  }

  return <aside className={`reader-panel dictionary-panel ${open ? "open" : ""}`} aria-label="Dictionary">
    <header><div><small>DICTIONARY</small><strong>Look up a word</strong></div><button onClick={onClose}>Done</button></header>
    <form onSubmit={submit}><input value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Word to define" spellCheck={false} /><button type="submit">Define</button></form>
    <div className="dictionary-results" aria-live="polite">
      {state.status === "loading" && <div className="dictionary-loading"><i /><span>Looking up <strong>{word}</strong></span></div>}
      {state.status === "error" && <div className="dictionary-empty"><span aria-hidden="true">Aa</span><p>{state.message}</p></div>}
      {state.status === "ready" && state.entry && <DictionaryResult entry={state.entry} saved={saved} onPronounce={pronounce} onSave={keepWord} />}
    </div>
    <footer>{state.entry?.source === "system" ? "Definition from your Mac’s active dictionaries." : "Online definitions provided by Free Dictionary API."}</footer>
  </aside>;
}

function DictionaryResult({ entry, saved, onPronounce, onSave }: { entry: DictionaryEntry; saved: boolean; onPronounce: (word: string) => void; onSave: (entry: DictionaryEntry) => void }) {
  return <article className="dictionary-entry">
    <div className="dictionary-word"><span><h2>{entry.word}</h2>{entry.phonetic && <p>{entry.phonetic}</p>}</span><div className="dictionary-word-actions"><button onClick={() => onPronounce(entry.word)} aria-label={`Hear ${entry.word} pronounced`}><i aria-hidden="true"><SpeakerHighIcon size={12} weight="regular" /></i><span>Hear it</span></button><button className={saved ? "saved" : ""} onClick={() => onSave(entry)} disabled={saved}><i aria-hidden="true">{saved ? <CheckIcon size={12} weight="bold" /> : <PlusIcon size={12} weight="regular" />}</i><span>{saved ? "Saved" : "Save word"}</span></button></div></div>
    {entry.meanings.map((meaning, meaningIndex) => <section key={`${meaning.partOfSpeech}-${meaningIndex}`}>
      <h3><span>{meaning.partOfSpeech}</span><i /></h3>
      <ol>{meaning.definitions.map((definition, index) => <li key={`${definition.definition}-${index}`}><p>{definition.definition}</p>{definition.example && <q>{definition.example}</q>}{definition.synonyms.length > 0 && <small><b>Similar</b> {definition.synonyms.join(" · ")}</small>}</li>)}</ol>
    </section>)}
  </article>;
}
