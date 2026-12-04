import { useEffect, useRef, useState } from "react";
import type { RenderTask } from "pdfjs-dist";
import { BookRecord } from "../types/book";
import { LoadedPdf, loadPdf } from "../pdf/pdf";
import { ReadingRadio } from "./ReadingRadio";
import { PageTurnSoundPlayer } from "./pageTurnSound";
import { FinishedBookAction } from "./FinishedBookAction";
import { BookSearchPanel, BookSearchResult } from "./BookSearchPanel";
import "./PdfReader.css";

type Props = { book: BookRecord; initialRadioOpen?: boolean; onFinished: (finishedAt?: number) => Promise<void>; onReview: () => void; onClose: () => void; onProgress: (location: string, progress: number) => void };

function savedPage(location?: string) {
  const page = Number(location?.match(/^pdf:(\d+)$/)?.[1]);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function PdfReader({ book, initialRadioOpen = false, onFinished, onReview, onClose, onProgress }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLElement>(null);
  const searchRun = useRef(0);
  const pageText = useRef(new Map<number, string>());
  const loadedPdf = useRef<LoadedPdf | undefined>(undefined);
  const renderTask = useRef<RenderTask | undefined>(undefined);
  const pageSound = useRef<PageTurnSoundPlayer | undefined>(undefined);
  const [page, setPage] = useState(() => savedPage(book.lastLocation));
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [viewportVersion, setViewportVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [radioOpen, setRadioOpen] = useState(initialRadioOpen);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<BookSearchResult[]>([]);
  const [searchActive, setSearchActive] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const sound = new PageTurnSoundPlayer();
    pageSound.current = sound;
    loadPdf(book.file).then((loaded) => {
      if (cancelled) return void loaded.destroy();
      loadedPdf.current = loaded;
      setPages(loaded.document.numPages);
      setPage((current) => Math.min(current, loaded.document.numPages));
    }).catch((cause) => {
      console.error(cause);
      setError("This PDF could not be opened.");
      setLoading(false);
    });
    return () => {
      cancelled = true;
      renderTask.current?.cancel();
      pageSound.current?.dispose();
      void loadedPdf.current?.destroy();
    };
  }, [book.id]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportVersion((value) => value + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const document = loadedPdf.current?.document;
    const target = canvas.current;
    const container = stage.current;
    if (!document || !target || !container || !pages) return;
    let cancelled = false;
    setLoading(true);
    document.getPage(page).then(async (pdfPage) => {
      if (cancelled) return;
      const natural = pdfPage.getViewport({ scale: 1 });
      const fit = Math.min((container.clientWidth - 96) / natural.width, (container.clientHeight - 72) / natural.height);
      const cssScale = Math.max(.2, fit) * zoom;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = pdfPage.getViewport({ scale: cssScale * pixelRatio });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      target.style.width = `${Math.ceil(natural.width * cssScale)}px`;
      target.style.height = `${Math.ceil(natural.height * cssScale)}px`;
      const context = target.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas is unavailable");
      renderTask.current?.cancel();
      const task = pdfPage.render({ canvas: target, canvasContext: context, viewport });
      renderTask.current = task;
      await task.promise;
      if (!cancelled) setLoading(false);
    }).catch((cause: { name?: string }) => {
      if (!cancelled && cause?.name !== "RenderingCancelledException") {
        console.error(cause);
        setError("This page could not be rendered.");
        setLoading(false);
      }
    });
    return () => { cancelled = true; renderTask.current?.cancel(); };
  }, [page, pages, zoom, viewportVersion]);

  useEffect(() => {
    if (!pages) return;
    onProgress(`pdf:${page}`, page / pages);
  }, [onProgress, page, pages]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "f") {
        event.preventDefault();
        setSearchOpen(true);
        setActionsOpen(false);
        setRadioOpen(false);
        return;
      }
      if ((event.target as HTMLElement | null)?.matches("input, textarea, select")) return;
      if (["ArrowRight", "PageDown", " "].includes(event.key)) { event.preventDefault(); move(1); }
      if (["ArrowLeft", "PageUp"].includes(event.key)) { event.preventDefault(); move(-1); }
      if (event.key === "Escape") {
        if (searchOpen) closeSearch();
        else if (actionsOpen) setActionsOpen(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (!actionsOpen) return;
    const close = (event: PointerEvent) => { if (!actions.current?.contains(event.target as Node)) setActionsOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setActionsOpen(false); };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [actionsOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const query = searchQuery.trim();
    const run = ++searchRun.current;
    if (query.length < 2) {
      setSearchResults([]);
      setSearchActive(-1);
      setSearching(false);
      setSearchProgress(0);
      return;
    }
    const timer = window.setTimeout(() => void searchPdf(query, run), 180);
    return () => window.clearTimeout(timer);
  }, [searchOpen, searchQuery]);

  function closeSearch() {
    searchRun.current += 1;
    setSearchOpen(false);
    setSearching(false);
  }

  async function searchPdf(query: string, run: number) {
    const document = loadedPdf.current?.document;
    if (!document) return;
    setSearching(true);
    setSearchProgress(0);
    setSearchResults([]);
    setSearchActive(-1);
    const found: BookSearchResult[] = [];
    const needle = query.toLocaleLowerCase();
    try {
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        if (run !== searchRun.current) return;
        let text = pageText.current.get(pageNumber);
        if (text == null) {
          const pdfPage = await document.getPage(pageNumber);
          const content = await pdfPage.getTextContent();
          text = content.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
          pageText.current.set(pageNumber, text);
        }
        const lower = text.toLocaleLowerCase();
        let offset = lower.indexOf(needle);
        while (offset >= 0) {
          const before = text.slice(Math.max(0, offset - 54), offset).trimStart();
          const after = text.slice(offset + query.length, offset + query.length + 54).trimEnd();
          found.push({ id: `${pageNumber}-${offset}`, target: pageNumber, label: `Page ${pageNumber}`, pre: `${offset > 54 ? "…" : ""}${before}`, match: text.slice(offset, offset + query.length), post: `${after}${offset + query.length + 54 < text.length ? "…" : ""}` });
          offset = lower.indexOf(needle, offset + Math.max(1, needle.length));
        }
        if (found.length) setSearchResults([...found]);
        setSearchProgress(pageNumber / document.numPages);
      }
    } catch (cause) {
      console.error(cause);
    } finally {
      if (run === searchRun.current) { setSearching(false); setSearchProgress(1); }
    }
  }

  function selectSearchResult(index: number) {
    const result = searchResults[index];
    if (!result || typeof result.target !== "number") return;
    setSearchActive(index);
    setPage(result.target);
  }

  function move(amount: number) {
    setPage((current) => {
      const next = Math.max(1, Math.min(pages || 1, current + amount));
      if (next !== current) {
        pageSound.current?.play(amount > 0 ? "next" : "previous", "soft");
      }
      return next;
    });
  }

  const percent = pages ? Math.round(page / pages * 100) : 0;

  return <main className="pdf-reader">
    <header className="pdf-reader-hud">
      <button className="pdf-reader-exit" onClick={onClose}><span>←</span> Library</button>
      <div className="pdf-reader-location"><small title={book.title}>{book.title}</small><strong>{pages ? `Page ${page} of ${pages}` : "Opening PDF"}</strong></div>
      <nav ref={actions} aria-label="PDF view controls"><button className={`pdf-reader-book ${actionsOpen ? "active" : ""}`} onClick={() => { setActionsOpen((open) => !open); setRadioOpen(false); }} aria-expanded={actionsOpen}>Book</button><button className={`pdf-reader-ambience ${radioOpen ? "active" : ""}`} onClick={() => { setRadioOpen((open) => !open); setActionsOpen(false); }}>Radio</button><button onClick={() => setZoom((value) => Math.max(.65, value - .1))} aria-label="Zoom out">−</button><button className="pdf-reader-fit" onClick={() => setZoom(1)}>Fit</button><button onClick={() => setZoom((value) => Math.min(2.2, value + .1))} aria-label="Zoom in">+</button>{actionsOpen && <aside className="pdf-book-popover"><small>LIBRARY</small><strong title={book.title}>{book.title}</strong><FinishedBookAction finishedAt={book.finishedAt} rating={book.rating} onChange={onFinished} onReview={onReview} /></aside>}</nav>
    </header>
    <div ref={stage} className="pdf-reader-stage">
      <canvas ref={canvas} className={loading ? "loading" : ""} aria-label={`${book.title}, page ${page}`} />
      {loading && !error && <div className="pdf-reader-loading">Preparing page {page}</div>}
      {error && <div className="pdf-reader-error"><strong>Unable to display this PDF</strong><span>{error}</span><button onClick={onClose}>Return to library</button></div>}
    </div>
    <button className="pdf-page-turn pdf-page-turn-left" onClick={() => move(-1)} disabled={page <= 1} aria-label="Previous page">‹</button>
    <button className="pdf-page-turn pdf-page-turn-right" onClick={() => move(1)} disabled={!pages || page >= pages} aria-label="Next page">›</button>
    <BookSearchPanel open={searchOpen} query={searchQuery} results={searchResults} activeIndex={searchActive} searching={searching} progress={searchProgress} onQuery={setSearchQuery} onSelect={selectSearchResult} onClose={closeSearch} />
    <footer className="pdf-reader-footer"><span>{percent}%</span><input type="range" min="1" max={Math.max(1, pages)} value={page} onChange={(event) => setPage(Number(event.target.value))} aria-label="PDF page" aria-valuetext={`Page ${page} of ${pages}`} style={{ "--pdf-progress": `${percent}%` } as React.CSSProperties} /><span>{pages ? `${page} / ${pages}` : "—"}</span></footer>
    <ReadingRadio open={radioOpen} onClose={() => setRadioOpen(false)} onOpen={() => setRadioOpen(true)} />
  </main>;
}
