import { useEffect, useRef, useState } from "react";
import type { RenderTask } from "pdfjs-dist";
import { BookRecord } from "../types/book";
import { LoadedPdf, loadPdf } from "../pdf/pdf";
import { ReadingRadio } from "./ReadingRadio";
import "./PdfReader.css";

type Props = { book: BookRecord; onClose: () => void; onProgress: (location: string, progress: number) => void };

function savedPage(location?: string) {
  const page = Number(location?.match(/^pdf:(\d+)$/)?.[1]);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function PdfReader({ book, onClose, onProgress }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const loadedPdf = useRef<LoadedPdf | undefined>(undefined);
  const renderTask = useRef<RenderTask | undefined>(undefined);
  const pageSound = useRef<HTMLAudioElement | undefined>(undefined);
  const [page, setPage] = useState(() => savedPage(book.lastLocation));
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [viewportVersion, setViewportVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [radioOpen, setRadioOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const sound = new Audio("/audio/page-turn/recorded-page-turn.wav");
    sound.preload = "auto";
    sound.volume = .24;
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
      pageSound.current?.pause();
      void loadedPdf.current?.destroy();
    };
  }, [book]);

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
      if ((event.target as HTMLElement | null)?.matches("input, textarea, select")) return;
      if (["ArrowRight", "PageDown", " "].includes(event.key)) { event.preventDefault(); move(1); }
      if (["ArrowLeft", "PageUp"].includes(event.key)) { event.preventDefault(); move(-1); }
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function move(amount: number) {
    setPage((current) => {
      const next = Math.max(1, Math.min(pages || 1, current + amount));
      if (next !== current) {
        const sound = pageSound.current;
        if (sound) { sound.currentTime = 0; void sound.play().catch(() => undefined); }
      }
      return next;
    });
  }

  const percent = pages ? Math.round(page / pages * 100) : 0;

  return <main className="pdf-reader">
    <header className="pdf-reader-hud">
      <button className="pdf-reader-exit" onClick={onClose}><span>←</span> Library</button>
      <div className="pdf-reader-location"><small>{book.title}</small><strong>{pages ? `Page ${page} of ${pages}` : "Opening PDF"}</strong></div>
      <nav aria-label="PDF view controls"><button className={`pdf-reader-ambience ${radioOpen ? "active" : ""}`} onClick={() => setRadioOpen((open) => !open)}>Radio</button><button onClick={() => setZoom((value) => Math.max(.65, value - .1))} aria-label="Zoom out">−</button><button className="pdf-reader-fit" onClick={() => setZoom(1)}>Fit</button><button onClick={() => setZoom((value) => Math.min(2.2, value + .1))} aria-label="Zoom in">+</button></nav>
    </header>
    <div ref={stage} className="pdf-reader-stage">
      <canvas ref={canvas} className={loading ? "loading" : ""} aria-label={`${book.title}, page ${page}`} />
      {loading && !error && <div className="pdf-reader-loading">Preparing page {page}</div>}
      {error && <div className="pdf-reader-error"><strong>Unable to display this PDF</strong><span>{error}</span><button onClick={onClose}>Return to library</button></div>}
    </div>
    <button className="pdf-page-turn pdf-page-turn-left" onClick={() => move(-1)} disabled={page <= 1} aria-label="Previous page">‹</button>
    <button className="pdf-page-turn pdf-page-turn-right" onClick={() => move(1)} disabled={!pages || page >= pages} aria-label="Next page">›</button>
    <footer className="pdf-reader-footer"><span>{percent}%</span><input type="range" min="1" max={Math.max(1, pages)} value={page} onChange={(event) => setPage(Number(event.target.value))} aria-label="PDF page" aria-valuetext={`Page ${page} of ${pages}`} style={{ "--pdf-progress": `${percent}%` } as React.CSSProperties} /><span>{pages ? `${page} / ${pages}` : "—"}</span></footer>
    <ReadingRadio open={radioOpen} onClose={() => setRadioOpen(false)} onOpen={() => setRadioOpen(true)} />
  </main>;
}
