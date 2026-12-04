import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpeningProfile, ReadingAtmosphere, ReadingPace } from "../data/bookOpening";
import { useObjectUrl } from "../library/useObjectUrl";
import { BookRecord } from "../types/book";
import { openingContext } from "./bookOpeningContext";
import "./BookOpening.css";

type OpeningAnswer = Pick<BookOpeningProfile, "genre" | "intention" | "pace" | "atmosphere">;
type Props = { book: BookRecord; onBack: () => void; onBegin: (profile: OpeningAnswer) => void };

const PACES: Array<{ id: ReadingPace; name: string; detail: string }> = [
  { id: "unhurried", name: "Unhurried", detail: "Short visits, with room to linger." },
  { id: "steady", name: "Steady", detail: "A consistent rhythm without a deadline." },
  { id: "immersive", name: "Immersive", detail: "Longer sessions when the book takes hold." },
];

const GENRES = ["Literary fiction", "Mystery", "Speculative fiction", "Romance", "History", "Nonfiction", "Poetry"];
const LAST_STAGE = 4;

export function BookOpening({ book, onBack, onBegin }: Props) {
  const cover = useObjectUrl(book.cover, book.coverType);
  const initialContext = useMemo(() => openingContext(book), [book]);
  const [genre, setGenre] = useState(initialContext.genre ?? "");
  const context = useMemo(() => openingContext(book, genre || undefined), [book, genre]);
  const [intention, setIntention] = useState("");
  const [pace, setPace] = useState<ReadingPace>("steady");
  const [atmosphere, setAtmosphere] = useState<ReadingAtmosphere>("quiet");
  const [stage, setStage] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const transitionTimer = useRef<number | undefined>(undefined);
  const introTimer = useRef<number | undefined>(undefined);

  const moveTo = (next: number) => {
    if (leaving || next < 0 || next > LAST_STAGE) return;
    window.clearTimeout(introTimer.current);
    setLeaving(true);
    window.clearTimeout(transitionTimer.current);
    transitionTimer.current = window.setTimeout(() => { setStage(next); setLeaving(false); }, 180);
  };

  useEffect(() => {
    introTimer.current = window.setTimeout(() => moveTo(1), 3000);
    return () => { window.clearTimeout(introTimer.current); window.clearTimeout(transitionTimer.current); };
  }, []);

  const begin = () => onBegin({ genre: genre || undefined, intention: intention.trim(), pace, atmosphere });

  return <main className="book-opening" data-stage={stage} style={{ "--opening-accent": book.accent } as React.CSSProperties}>
    <header className="book-opening-header"><button onClick={onBack}><span>←</span> Library</button><span>Arrakis · Opening</span><button className="book-opening-skip" onClick={begin}>Skip</button></header>
    <div className="book-opening-room">
      <section className="book-opening-portrait" aria-label={`${book.title} cover`}>
        <div className="book-opening-halo" />
        <div className="book-opening-cover"><span className="book-opening-pages" />{cover ? <img src={cover} alt={`Cover of ${book.title}`} /> : <div><small>{book.author}</small><strong>{book.title}</strong></div>}</div>
        <div className="book-opening-credit"><strong title={book.title}>{book.title}</strong><span>{book.author}</span></div>
      </section>

      <section className="book-opening-narrative">
        <div className="book-opening-progress" aria-label={`Opening step ${stage + 1} of ${LAST_STAGE + 1}`}>{Array.from({ length: LAST_STAGE + 1 }, (_, index) => <i key={index} className={index <= stage ? "reached" : ""} />)}</div>
        <div key={stage} className={`book-opening-scene ${leaving ? "leaving" : ""}`} aria-live="polite">
          {stage === 0 && <IntroScene book={book} onContinue={() => moveTo(1)} />}
          {stage === 1 && <ContextScene context={context} genre={genre} needsGenre={!initialContext.genre} onGenre={setGenre} onNext={() => moveTo(2)} />}
          {stage === 2 && <IntentionScene value={intention} onChange={setIntention} onNext={() => moveTo(3)} />}
          {stage === 3 && <PaceScene value={pace} onChange={setPace} onNext={() => moveTo(4)} />}
          {stage === 4 && <AtmosphereScene value={atmosphere} onChange={setAtmosphere} onBegin={begin} />}
        </div>
        {stage > 0 && <button className="book-opening-back" onClick={() => moveTo(stage - 1)}>← Back</button>}
      </section>
    </div>
  </main>;
}

function IntroScene({ book, onContinue }: { book: BookRecord; onContinue: () => void }) {
  return <div className="opening-scene-copy opening-scene-intro"><small>ARRAKIS PRESENTS</small><h1 aria-label="Before you begin…">Before you begin<span className="opening-ellipsis" aria-hidden="true"><i>•</i><i>•</i><i>•</i></span></h1><p><em>{book.title}</em><br />A book by {book.author}</p><button className="book-opening-next" onClick={onContinue}>Enter <span>→</span></button></div>;
}

function ContextScene({ context, genre, needsGenre, onGenre, onNext }: { context: ReturnType<typeof openingContext>; genre: string; needsGenre: boolean; onGenre: (value: string) => void; onNext: () => void }) {
  return <div className="opening-scene-copy"><small>THE BOOK</small><h1>{context.heading}.</h1><p>{context.guidance}</p>
    {needsGenre && <div className="opening-genre"><span>{genre ? "You chose" : "This edition did not include its genre."}</span><div>{GENRES.map((option) => <button key={option} className={genre === option ? "selected" : ""} onClick={() => onGenre(option)}>{option}</button>)}</div></div>}
    {context.genre && !needsGenre && <strong className="opening-genre-line">{context.genre}</strong>}
    {!!context.facts.length && <div className="book-opening-facts">{context.facts.map((fact) => <span key={fact}>{fact}</span>)}</div>}
    <button className="book-opening-next" onClick={onNext}>Continue <span>→</span></button>
  </div>;
}

function IntentionScene({ value, onChange, onNext }: { value: string; onChange: (value: string) => void; onNext: () => void }) {
  return <div className="opening-scene-copy"><small>YOUR INTENTION</small><h1>What brought you to this book?</h1><p>A sentence is enough. We’ll keep it for the person you are when you reach the final page.</p><textarea autoFocus value={value} onChange={(event) => onChange(event.target.value)} maxLength={240} placeholder="I’m reading this because…" /><button className="book-opening-next" onClick={onNext}>{value.trim() ? "Keep this thought" : "Leave it unwritten"} <span>→</span></button></div>;
}

function PaceScene({ value, onChange, onNext }: { value: ReadingPace; onChange: (value: ReadingPace) => void; onNext: () => void }) {
  return <div className="opening-scene-copy"><small>YOUR RHYTHM</small><h1>How should this book move?</h1><p>This is a preference, not a promise. Arrakis will never turn reading into homework.</p><div className="opening-option-list">{PACES.map((option) => <button key={option.id} className={value === option.id ? "selected" : ""} onClick={() => onChange(option.id)}><span><strong>{option.name}</strong><small>{option.detail}</small></span><i>{value === option.id ? "●" : "○"}</i></button>)}</div><button className="book-opening-next" onClick={onNext}>Continue <span>→</span></button></div>;
}

function AtmosphereScene({ value, onChange, onBegin }: { value: ReadingAtmosphere; onChange: (value: ReadingAtmosphere) => void; onBegin: () => void }) {
  return <div className="opening-scene-copy"><small>THE ROOM</small><h1>How should it feel when the page opens?</h1><p>Choose silence, or let Reading Radio find a quiet pulse for the room.</p><div className="opening-room-options"><button className={value === "quiet" ? "selected" : ""} onClick={() => onChange("quiet")}><i>◯</i><span><strong>Quiet</strong><small>Just you and the page.</small></span></button><button className={value === "radio" ? "selected" : ""} onClick={() => onChange("radio")}><i>≋</i><span><strong>Reading Radio</strong><small>Choose a soundtrack next.</small></span></button></div><button className="book-opening-next book-opening-begin" onClick={onBegin}>The book is ready <span>→</span></button><em>Your choices stay on this device.</em></div>;
}
