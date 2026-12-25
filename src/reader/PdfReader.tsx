import { useEffect, useRef, useState } from "react";
import { modifierLabel } from "../ui/platform";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import type { RenderTask } from "pdfjs-dist";
import { BookCollection, BookRecord } from "../types/book";
import { LoadedPdf, loadPdf } from "../pdf/pdf";
import { ReadingRadio } from "./ReadingRadio";
import { PageTurnSoundPlayer } from "./pageTurnSound";
import { ReadingSettings } from "./ReadingSettings";
import { useReaderSettings } from "./readerSettings";
import { BookSearchPanel, BookSearchResult } from "./BookSearchPanel";
import { attachPageSwipe } from "./pageSwipe";
import { SemanticSearch, semanticPassages, type SemanticPassage } from "./semanticSearch";
import { BookSearchMode, SEARCH_RESULT_LIMIT, createBookMatcher, searchExcerpt } from "./bookSearch";
import "./PdfReader.css";

type Props = { book: BookRecord; collections: BookCollection[]; onToggleCollection: (collectionId: string, bookId: string) => Promise<void>; onFinished: (finishedAt?: number) => Promise<void>; onReview: () => void; onClose: () => void; onProgress: (location: string, progress: number) => void };

// Spreads pair pages like a printed book: the cover alone, then 2–3, 4–5…
const MIN_SPREAD_WIDTH = 860;
function spreadStart(page: number) { return page <= 1 ? 1 : page % 2 === 0 ? page : page - 1; }

function savedPage(location?: string) {
  const page = Number(location?.match(/^pdf:(\d+)$/)?.[1]);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function PdfReader({ book, collections, onToggleCollection, onFinished, onReview, onClose, onProgress }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const facingCanvas = useRef<HTMLCanvasElement>(null);
  const spread = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLElement>(null);
  const searchRun = useRef(0);
  const semanticSearch = useRef<SemanticSearch | undefined>(undefined);
  const pageText = useRef(new Map<number, string>());
  const loadedPdf = useRef<LoadedPdf | undefined>(undefined);
  const renderTasks = useRef<RenderTask[]>([]);
  const pageSound = useRef<PageTurnSoundPlayer | undefined>(undefined);
  const [page, setPage] = useState(() => savedPage(book.lastLocation));
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [viewportVersion, setViewportVersion] = useState(0);
  const [stageWidth, setStageWidth] = useState(0);
  const [settings, setSettings] = useReaderSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [margins, setMargins] = useState({ left: 0, right: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [radioOpen, setRadioOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<BookSearchMode>("exact");
  const [searchError, setSearchError] = useState<string>();
  const [searchStatus, setSearchStatus] = useState("");
  const [searchRetry, setSearchRetry] = useState(0);

  const [searchResults, setSearchResults] = useState<BookSearchResult[]>([]);
  const [searchSelected, setSearchSelected] = useState<string>();
  const [searching, setSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState(0);
  const spreadActive = settings.layout === "spread" && pages > 1 && stageWidth >= MIN_SPREAD_WIDTH;
  const firstShown = spreadActive ? spreadStart(page) : page;
  const shownPages = spreadActive && firstShown > 1 && firstShown < pages ? [firstShown, firstShown + 1] : [firstShown];
  const lastShown = shownPages[shownPages.length - 1];

  useEffect(() => () => { semanticSearch.current?.dispose(); semanticSearch.current = undefined; }, [book.id]);

  useEffect(() => {
    const surface = stage.current?.parentElement;
    if (!surface) return;
    return attachPageSwipe(surface, {
      enabled: () => zoom <= 1 && !!pages && !loading && !error && !searchOpen && !radioOpen && !settingsOpen,
      canStart: (target) => !!target.closest(".pdf-reader-stage, .pdf-page-turn"),
      onSwipe: (direction) => move(direction === "left" ? 1 : -1),
    });
  }, [zoom, pages, loading, error, searchOpen, radioOpen, settingsOpen, spreadActive]);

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
      renderTasks.current.forEach((task) => task.cancel());
      pageSound.current?.dispose();
      void loadedPdf.current?.destroy();
    };
  }, [book.id]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() => { setViewportVersion((value) => value + 1); setStageWidth(element.clientWidth); });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = stage.current;
    const sheet = spread.current;
    if (!container || !sheet) return;
    const updateMargins = () => {
      const bounds = container.getBoundingClientRect();
      const pageBounds = sheet.getBoundingClientRect();
      // Keep the permanent outer rails available when a zoomed page scrolls,
      // but never place a page-turn target over visible page content.
      const left = Math.max(bounds.left, Math.min(bounds.right, pageBounds.left));
      const right = window.innerWidth - Math.min(bounds.right, Math.max(bounds.left, pageBounds.right));
      setMargins((current) => current.left === left && current.right === right ? current : { left, right });
    };
    const observer = new ResizeObserver(updateMargins);
    observer.observe(container);
    observer.observe(sheet);
    container.addEventListener("scroll", updateMargins, { passive: true });
    updateMargins();
    return () => { observer.disconnect(); container.removeEventListener("scroll", updateMargins); };
  }, []);

  useEffect(() => {
    const document = loadedPdf.current?.document;
    const container = stage.current;
    const sheets = [canvas.current, facingCanvas.current];
    if (!document || !container || !pages || shownPages.some((_, index) => !sheets[index])) return;
    let cancelled = false;
    setLoading(true);
    Promise.all(shownPages.map((number) => document.getPage(number))).then(async (pdfPages) => {
      if (cancelled) return;
      // Fit the whole spread: both pages share one scale so their type matches.
      const naturals = pdfPages.map((pdfPage) => pdfPage.getViewport({ scale: 1 }));
      const width = naturals.reduce((sum, viewport) => sum + viewport.width, 0);
      const height = Math.max(...naturals.map((viewport) => viewport.height));
      const fit = Math.min((container.clientWidth - 96 - (naturals.length - 1) * 2) / width, (container.clientHeight - 72) / height);
      const cssScale = Math.max(.2, fit) * zoom;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      renderTasks.current.forEach((task) => task.cancel());
      renderTasks.current = pdfPages.map((pdfPage, index) => {
        const target = sheets[index]!;
        const viewport = pdfPage.getViewport({ scale: cssScale * pixelRatio });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        target.style.width = `${Math.ceil(naturals[index].width * cssScale)}px`;
        target.style.height = `${Math.ceil(naturals[index].height * cssScale)}px`;
        const context = target.getContext("2d", { alpha: false });
        if (!context) throw new Error("Canvas is unavailable");
        return pdfPage.render({ canvas: target, canvasContext: context, viewport });
      });
      await Promise.all(renderTasks.current.map((task) => task.promise));
      if (!cancelled) setLoading(false);
    }).catch((cause: { name?: string }) => {
      if (!cancelled && cause?.name !== "RenderingCancelledException") {
        console.error(cause);
        setError("This page could not be rendered.");
        setLoading(false);
      }
    });
    return () => { cancelled = true; renderTasks.current.forEach((task) => task.cancel()); };
  }, [shownPages.join(), pages, zoom, viewportVersion]);

  useEffect(() => {
    if (!pages) return;
    onProgress(`pdf:${page}`, page / pages);
  }, [onProgress, page, pages]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "f") {
        event.preventDefault();
        openBookSearch();
        return;
      }
      if ((event.target as HTMLElement | null)?.matches("input, textarea, select")) return;
      if (event.key === " " && (event.target as HTMLElement | null)?.closest("button")) return;
      if (["ArrowRight", "PageDown", " "].includes(event.key)) { event.preventDefault(); move(1); }
      if (["ArrowLeft", "PageUp"].includes(event.key)) { event.preventDefault(); move(-1); }
      if (event.key === "Escape") {
        if (searchOpen) closeSearch();
        else if (settingsOpen) setSettingsOpen(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    const run = ++searchRun.current;
    setSearchError(undefined);
    setSearchStatus(searchMode === "deep" ? "Reading the book’s passages…" : "Searching the whole book…");
    setSearchResults([]);
    setSearchSelected(undefined);
    setSearchProgress(0);
    const query = searchQuery.trim();
    if (!searchOpen || query.length < 2 || !pages) { setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(() => void searchPdf(query, run), 180);
    return () => { window.clearTimeout(timer); searchRun.current += 1; semanticSearch.current?.cancel(); };
  }, [searchOpen, searchQuery, searchMode, pages, searchRetry]);

  function openBookSearch() {
    setSearchOpen(true);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#book-search-panel input")?.focus());
    setSettingsOpen(false);
    setRadioOpen(false);
  }

  function closeSearch() {
    searchRun.current += 1;
    setSearchOpen(false);
    setSearching(false);
  }

  async function searchPdf(query: string, run: number) {
    const document = loadedPdf.current?.document;
    if (!document) return;
    let found: BookSearchResult[] = [];
    const passages: SemanticPassage[] = [];
    const candidates = new Map<string, BookSearchResult>();
    const match = createBookMatcher(query, searchMode);
    let hasText = false;
    try {
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        if (run !== searchRun.current) return;
        let text = pageText.current.get(pageNumber);
        if (text == null) {
          const pdfPage = await document.getPage(pageNumber);
          const content = await pdfPage.getTextContent();
          if (run !== searchRun.current) return;
          text = content.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
          pageText.current.set(pageNumber, text);
        }
        hasText ||= !!text.trim();
        if (searchMode === "deep") {
          for (const passage of semanticPassages(text)) {
            const id = `${pageNumber}-${passage.start}`;
            passages.push({ id, text: passage.text, lexicalScore: match(passage.text)[0]?.score });
            candidates.set(id, { id, target: pageNumber, label: `Page ${pageNumber}`, pre: "", match: passage.text.replace(/\s+/g, " "), post: "" });
          }
        } else {
          for (const result of match(text)) found.push({ id: `${pageNumber}-${result.start}`, target: pageNumber, label: `Page ${pageNumber}`, score: result.score, ...searchExcerpt(text, result) });
          found = found.slice(0, SEARCH_RESULT_LIMIT);
          setSearchResults([...found]);
        }
        setSearchProgress(pageNumber / document.numPages);
        // Let typing, closing the panel and cancellation run between pages.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
      if (run !== searchRun.current) return;
      if (searchMode === "deep" && passages.length) {
        semanticSearch.current ??= new SemanticSearch();
        const hits = await semanticSearch.current.search(query, passages, ({ message, progress }) => {
          if (run === searchRun.current) { setSearchStatus(message); setSearchProgress(progress); }
        });
        if (run !== searchRun.current) return;
        setSearchResults(hits.map(({ id, score }) => ({ ...candidates.get(id)!, score })));
      }
      if (run === searchRun.current && !hasText) setSearchError("This PDF has no searchable text. Scanned pages need text recognition (OCR) before they can be searched.");
    } catch (cause) {
      if (run !== searchRun.current) return;
      console.error(cause);
      if (searchMode === "deep" && cause instanceof Error) setSearchError(cause.message);
      else if (run === searchRun.current) setSearchError("Search could not finish. Some pages may not have been searched. Try changing your search or reopening the book.");
    } finally {
      if (run === searchRun.current) setSearching(false);
    }
  }

  function selectSearchResult(index: number) {
    const result = searchResults[index];
    if (!result || typeof result.target !== "number") return;
    setSearchSelected(result.id);
    setPage(result.target);
  }

  function move(amount: number) {
    setPage((current) => {
      const last = pages || 1;
      let next: number;
      if (spreadActive) {
        const start = spreadStart(current);
        next = amount > 0 ? start + (start === 1 ? 1 : 2) : Math.max(1, start - 2);
        if (next > last) next = current;
      } else next = Math.max(1, Math.min(last, current + amount));
      if (next !== current) pageSound.current?.play(amount > 0 ? "next" : "previous", settingsRef.current.pageTurnSound);
      return next;
    });
  }

  const percent = pages ? Math.round(lastShown / pages * 100) : 0;
  const pageLabel = shownPages.length > 1 ? `Pages ${shownPages[0]}–${lastShown}` : `Page ${firstShown}`;

  return <main className={`pdf-reader pdf-tone-${settings.theme}`}>
    <header className="pdf-reader-hud">
      <button className="pdf-reader-exit" onClick={onClose}><span>←</span> Library</button>
      <div className="pdf-reader-location"><small title={book.title}>{book.title}</small><strong>{pages ? `${pageLabel} of ${pages}` : "Opening PDF"}</strong></div>
      <nav ref={actions} aria-label="PDF view controls"><button className="pdf-reader-search" onClick={openBookSearch} aria-label="Search book" aria-expanded={searchOpen} aria-controls="book-search-panel" title={`Search book (${modifierLabel}+F)`}><MagnifyingGlassIcon size={16} /></button><button className={`pdf-reader-ambience ${radioOpen ? "active" : ""}`} onClick={() => { setRadioOpen((open) => !open); setSettingsOpen(false); }}>Radio</button><button onClick={() => setZoom((value) => Math.max(.65, value - .1))} aria-label="Zoom out">−</button><button className="pdf-reader-fit" onClick={() => setZoom(1)}>Fit</button><button onClick={() => setZoom((value) => Math.min(2.2, value + .1))} aria-label="Zoom in">+</button><button className={`pdf-reader-aa ${settingsOpen ? "active" : ""}`} aria-expanded={settingsOpen} onClick={() => { setSettingsOpen((open) => !open); setRadioOpen(false); setSearchOpen(false); }}>Aa</button></nav>
    </header>
    <div ref={stage} className="pdf-reader-stage">
      <div ref={spread} className={`pdf-spread ${shownPages.length > 1 ? "is-spread" : ""}`}>
        <canvas ref={canvas} className={loading ? "loading" : ""} aria-label={`${book.title}, page ${firstShown}`} />
        {shownPages.length > 1 && <canvas ref={facingCanvas} className={loading ? "loading" : ""} aria-label={`${book.title}, page ${lastShown}`} />}
      </div>
      {loading && !error && <div className="pdf-reader-loading">Preparing page {page}</div>}
      {error && <div className="pdf-reader-error"><strong>Unable to display this PDF</strong><span>{error}</span><button onClick={onClose}>Return to library</button></div>}
    </div>
    <button className="pdf-page-turn pdf-page-turn-left" style={{ width: margins.left }} onClick={() => move(-1)} disabled={!!error || firstShown <= 1} aria-label="Previous page"><span aria-hidden="true">‹</span></button>
    <button className="pdf-page-turn pdf-page-turn-right" style={{ width: margins.right }} onClick={() => move(1)} disabled={!!error || !pages || lastShown >= pages} aria-label="Next page"><span aria-hidden="true">›</span></button>
    <BookSearchPanel open={searchOpen} query={searchQuery} mode={searchMode} onMode={setSearchMode} error={searchError} status={searchStatus} onRetry={() => setSearchRetry((value) => value + 1)} results={searchResults} activeIndex={searchResults.findIndex((result) => result.id === searchSelected)} searching={searching} progress={searchProgress} onQuery={setSearchQuery} onSelect={selectSearchResult} onClose={closeSearch} />
    <footer className="pdf-reader-footer"><span>{percent}%</span><input type="range" min="1" max={Math.max(1, pages)} value={page} onChange={(event) => setPage(Number(event.target.value))} aria-label="PDF page" aria-valuetext={`${pageLabel} of ${pages}`} style={{ "--pdf-progress": `${percent}%` } as React.CSSProperties} /><span>{pages ? `${lastShown} / ${pages}` : "—"}</span></footer>
    <ReadingSettings open={settingsOpen} format="pdf" book={book} collections={collections} settings={settings} onChange={setSettings} onToggleCollection={onToggleCollection} onFinished={onFinished} onReview={onReview} onSoundPreview={(level) => pageSound.current?.play("next", level)} onClose={() => setSettingsOpen(false)} />
    <ReadingRadio open={radioOpen} onClose={() => setRadioOpen(false)} onOpen={() => setRadioOpen(true)} />
  </main>;
}
