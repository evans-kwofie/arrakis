import { useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { FolderSimplePlusIcon } from "@phosphor-icons/react/dist/icons/FolderSimplePlus";
import "foliate-js/view.js";
import { Overlayer } from "foliate-js/overlayer.js";
import { BookCollection, BookRecord, FoliateViewElement, RelocateDetail, TocItem } from "../types/book";
import { DropdownMenu } from "../ui/DropdownMenu";
import { listBookAnnotations, ReaderMark, saveBookAnnotations } from "../data/annotations";
import { ImageZoomOverlay, ZoomImage } from "./ImageZoomOverlay";
import { ReaderZoomControl } from "./ReaderZoomControl";
import { NarrationPanel } from "./NarrationPanel";
import { useSystemNarration } from "./useSystemNarration";
import { FEATURES } from "../config/features";
import { ReadingRadio } from "./ReadingRadio";
import { DictionaryContext, DictionaryPanel } from "./DictionaryPanel";
import { dictionaryTerm } from "./dictionary";
import { PageTurnSoundLevel, PageTurnSoundPlayer } from "./pageTurnSound";
import { fitFixedLayoutSection } from "./fixedLayoutSection";
import { FinishedBookAction } from "./FinishedBookAction";
import { BookSearchPanel, BookSearchResult } from "./BookSearchPanel";
import { attachPageSwipe } from "./pageSwipe";
import { SemanticSearch, semanticPassages, type SemanticPassage } from "./semanticSearch";
import { BookSearchMode, SEARCH_RESULT_LIMIT, createBookMatcher, searchExcerpt, searchableDocument } from "./bookSearch";

type Props = { book: BookRecord; collections: BookCollection[]; onToggleCollection: (collectionId: string, bookId: string) => Promise<void>; onFinished: (finishedAt?: number) => Promise<void>; onReview: () => void; onClose: () => void; onProgress: (location: string, progress: number) => void };
type ReaderTheme = "paper" | "sepia" | "night";
type ReaderFont = "literary" | "modern" | "classic";
type ReaderLayout = "single" | "spread";
type ReaderSettingsState = { theme: ReaderTheme; font: ReaderFont; fontSize: number; lineHeight: number; pageWidth: number; layout: ReaderLayout; pageTurnSound: PageTurnSoundLevel };
type Selection = { value: string; excerpt: string };
type SelectionMenuState = { x: number; y: number; placement: "above" | "below"; highlightId?: string };

const HIGHLIGHT_COLORS = [
  { name: "Honey", value: "#d8ad61" },
  { name: "Rose", value: "#d79288" },
  { name: "Sage", value: "#92ad87" },
  { name: "Sky", value: "#82a9bd" },
  { name: "Lilac", value: "#aa98bd" },
];

const DEFAULT_SETTINGS: ReaderSettingsState = { theme: "paper", font: "literary", fontSize: 18, lineHeight: 1.72, pageWidth: 680, layout: "spread", pageTurnSound: "soft" };
const THEME = {
  paper: { background: "#f1eee7", text: "#292823", heading: "#171713", link: "#8b553b", scheme: "light" },
  sepia: { background: "#e8dfcf", text: "#30291f", heading: "#1d1813", link: "#8a5638", scheme: "light" },
  night: { background: "#20211f", text: "#d5d1c8", heading: "#f0ece4", link: "#c38a61", scheme: "dark" },
} as const;
const FONT = {
  literary: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, serif',
  modern: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  classic: 'Baskerville, "Libre Baskerville", Georgia, serif',
};

function bookStyles(settings: ReaderSettingsState) {
  const theme = THEME[settings.theme];
  return `
    :root { color-scheme: ${theme.scheme}; --theme-bg-color: ${theme.background}; }
    html, body { background: ${theme.background} !important; color: ${theme.text} !important; }
    body { font-family: ${FONT[settings.font]} !important; font-size: ${settings.fontSize}px !important; line-height: ${settings.lineHeight} !important; text-rendering: optimizeLegibility; }
    p { margin-block: 0 1.28em !important; }
    h1, h2, h3 { color: ${theme.heading} !important; font-weight: 400 !important; letter-spacing: -.025em !important; line-height: 1.16 !important; }
    a { color: ${theme.link} !important; }
    img, svg { max-width: 100% !important; max-height: 76vh !important; object-fit: contain !important; }
    img { cursor: zoom-in !important; }
    ::selection { background: rgba(190, 139, 86, .36); }
  `;
}

function applySettings(element: FoliateViewElement | undefined, settings: ReaderSettingsState) {
  if (!element?.renderer) return;
  const setAttribute = (name: string, value: string) => {
    if (element.renderer?.getAttribute(name) !== value) element.renderer?.setAttribute(name, value);
  };
  setAttribute("flow", "paginated");
  setAttribute("margin", settings.layout === "spread" ? "58px" : "72px");
  setAttribute("gap", settings.layout === "spread" ? "9%" : "7%");
  setAttribute("max-inline-size", `${settings.pageWidth}px`);
  setAttribute("max-column-count", settings.layout === "spread" ? "2" : "1");
  element.renderer.setStyles?.(bookStyles(settings));
}

function readStored<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; }
  catch { return fallback; }
}

const DEFAULTS_KEY = "arrakis-reader-defaults";
const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof ReaderSettingsState)[];

function sameSettings(a: ReaderSettingsState, b: ReaderSettingsState) {
  return SETTING_KEYS.every((key) => a[key] === b[key]);
}

// The reader's own defaults fill in any setting added after the user saved theirs.
function readDefaultSettings(): ReaderSettingsState {
  return { ...DEFAULT_SETTINGS, ...readStored<Partial<ReaderSettingsState>>(DEFAULTS_KEY, {}) };
}

function findTocItem(items: TocItem[], predicate: (item: TocItem) => boolean): TocItem | undefined {
  for (const item of items) {
    if (predicate(item)) return item;
    const nested = item.subitems ? findTocItem(item.subitems, predicate) : undefined;
    if (nested) return nested;
  }
}

export function FoliateReader({ book, collections, onToggleCollection, onFinished, onReview, onClose, onProgress }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<FoliateViewElement | undefined>(undefined);
  const onProgressRef = useRef(onProgress);
  const saveTimer = useRef<number | undefined>(undefined);
  const pageTurnSound = useRef<PageTurnSoundPlayer | undefined>(undefined);
  const latestProgress = useRef<{ location: string; progress: number } | undefined>(undefined);
  const currentLocation = useRef(book.lastLocation ?? "");
  const currentSection = useRef(0);
  const selection = useRef<Selection | undefined>(undefined);
  const fixedSectionFit = useRef<{ dispose: () => void } | undefined>(undefined);
  const marksRef = useRef<ReaderMark[]>([]);
  const searchRun = useRef(0);
  const semanticSearch = useRef<SemanticSearch | undefined>(undefined);
  const settingsKey = "arrakis-reader-settings";
  const [settings, setSettings] = useState<ReaderSettingsState>(() => ({ ...DEFAULT_SETTINGS, ...readStored<Partial<ReaderSettingsState>>(settingsKey, {}) }));
  const settingsRef = useRef(settings);
  const [marks, setMarks] = useState<ReaderMark[]>(() => listBookAnnotations(book.id));
  const [toc, setToc] = useState<TocItem[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [radioOpen, setRadioOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [narrationOpen, setNarrationOpen] = useState(false);
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const [dictionaryWord, setDictionaryWord] = useState("");
  const [dictionaryContext, setDictionaryContext] = useState<DictionaryContext>({ location: book.lastLocation ?? "", chapter: book.title, progress: book.progress });
  const [activeMarkId, setActiveMarkId] = useState<string>();
  const [noteDraft, setNoteDraft] = useState("");
  const [progress, setProgress] = useState(book.progress);
  const [seekPreview, setSeekPreview] = useState<number>();
  const [locationTotal, setLocationTotal] = useState(0);
  const [chapter, setChapter] = useState("");
  const [selectionMenu, setSelectionMenu] = useState<SelectionMenuState>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [zoomImage, setZoomImage] = useState<ZoomImage>();
  const [fixedSection, setFixedSection] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<BookSearchMode>("exact");
  const [searchError, setSearchError] = useState<string>();
  const [searchStatus, setSearchStatus] = useState("");
  const [searchRetry, setSearchRetry] = useState(0);

  const [searchReady, setSearchReady] = useState(false);
  const [searchResults, setSearchResults] = useState<BookSearchResult[]>([]);
  const [searchSelected, setSearchSelected] = useState<string>();
  const [searching, setSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState(0);

  useEffect(() => () => { semanticSearch.current?.dispose(); semanticSearch.current = undefined; }, [book.id]);
  const narration = useSystemNarration(view, book.languages?.[0]);

  useEffect(() => { onProgressRef.current = onProgress; }, [onProgress]);
  useEffect(() => { marksRef.current = marks; saveBookAnnotations(book.id, marks); }, [book.id, marks]);
  useEffect(() => { settingsRef.current = settings; localStorage.setItem(settingsKey, JSON.stringify(settings)); applySettings(view.current, settings); }, [settings]);
  useEffect(() => {
    if (tocOpen || settingsOpen || notesOpen || narrationOpen || dictionaryOpen || searchOpen) setRadioOpen(false);
  }, [dictionaryOpen, narrationOpen, notesOpen, searchOpen, settingsOpen, tocOpen]);
  useEffect(() => {
    if (tocOpen || settingsOpen || notesOpen || narrationOpen) setDictionaryOpen(false);
  }, [narrationOpen, notesOpen, settingsOpen, tocOpen]);
  useEffect(() => {
    if (!searchOpen || !(tocOpen || settingsOpen || notesOpen || narrationOpen || dictionaryOpen)) return;
    searchRun.current += 1;
    view.current?.clearSearch();
    setSearchOpen(false);
    setSearching(false);
  }, [dictionaryOpen, narrationOpen, notesOpen, searchOpen, settingsOpen, tocOpen]);
  useEffect(() => {
    const player = new PageTurnSoundPlayer();
    pageTurnSound.current = player;
    return () => { player.dispose(); pageTurnSound.current = undefined; };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "f") {
        event.preventDefault();
        openBookSearch();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select") || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === " " && target?.closest("button")) return;
      if (event.key === "ArrowRight" || event.key === "PageDown" || (event.key === " " && !event.shiftKey)) {
        event.preventDefault();
        turnPage("next");
      } else if (event.key === "ArrowLeft" || event.key === "PageUp" || (event.key === " " && event.shiftKey)) {
        event.preventDefault();
        turnPage("previous");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const run = ++searchRun.current;
    setSearchError(undefined);
    setSearchStatus(searchMode === "deep" ? "Reading the book’s passages…" : "Searching the whole book…");
    setSearchResults([]);
    setSearchSelected(undefined);
    setSearchProgress(0);
    view.current?.clearSearch();
    const query = searchQuery.trim();
    if (!searchOpen || query.length < 2 || !searchReady) { setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(() => void searchBook(query, run), 180);
    return () => { window.clearTimeout(timer); searchRun.current += 1; semanticSearch.current?.cancel(); };
  }, [searchOpen, searchQuery, searchMode, searchReady, searchRetry]);

  useEffect(() => {
    if (!selectionMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as HTMLElement | null)?.closest(".selection-menu")) setSelectionMenu(undefined);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectionMenu(undefined);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onEscape);
    };
  }, [selectionMenu]);

  useEffect(() => {
    const element = document.createElement("foliate-view") as FoliateViewElement;
    view.current = element;
    host.current?.append(element);
    let cancelled = false;
    setSearchReady(false);
    const onRelocate = (event: Event) => {
      const detail = (event as CustomEvent<RelocateDetail>).detail;
      const nextProgress = Number.isFinite(detail.fraction) ? Math.min(1, Math.max(0, detail.fraction!)) : 0;
      setProgress(nextProgress);
      if (detail.location?.total) setLocationTotal(detail.location.total);
      setChapter(detail.tocItem?.label ?? "");
      if (detail.section) currentSection.current = detail.section.current;
      if (!detail.cfi) return;
      currentLocation.current = detail.cfi;
      latestProgress.current = { location: detail.cfi, progress: nextProgress };
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => flushProgress(), 300);
    };
    const onLoad = (event: Event) => {
      const { doc, index } = (event as CustomEvent<{ doc: Document; index: number }>).detail;
      fixedSectionFit.current?.dispose();
      const fit = element.isFixedLayout ? undefined : fitFixedLayoutSection(doc);
      fixedSectionFit.current = fit;
      // Fully fixed-layout books already scale themselves in Foliate, but they
      // still must not receive Arrakis's decorative reflowable-book seam.
      setFixedSection(Boolean(fit) || Boolean(element.isFixedLayout));
      const captureSelection = (clientX?: number, clientY?: number) => {
        const selected = doc.getSelection();
        if (!selected?.rangeCount || selected.isCollapsed) return;
        const range = selected.getRangeAt(0).cloneRange();
        const excerpt = selected.toString().replace(/\s+/g, " ").trim();
        if (!excerpt) return;
        selection.current = { value: element.getCFI(index, range), excerpt };
        showSelectionMenu(doc, range, clientX, clientY);
      };
      doc.addEventListener("pointerup", (pointerEvent) => window.setTimeout(() => captureSelection(pointerEvent.clientX, pointerEvent.clientY)));
      doc.addEventListener("contextmenu", (contextEvent) => {
        const selected = doc.getSelection();
        if (!selected?.rangeCount || selected.isCollapsed) return;
        contextEvent.preventDefault();
        captureSelection(contextEvent.clientX, contextEvent.clientY);
      });
      doc.addEventListener("keyup", (keyboardEvent) => {
        if (keyboardEvent.shiftKey && keyboardEvent.key.startsWith("Arrow")) captureSelection();
      });
      doc.addEventListener("keydown", (keyboardEvent) => {
        if ((keyboardEvent.metaKey || keyboardEvent.ctrlKey) && keyboardEvent.key.toLocaleLowerCase() === "f") { keyboardEvent.preventDefault(); openBookSearch(); return; }
        if (keyboardEvent.key === "ArrowLeft") { keyboardEvent.preventDefault(); turnPage("previous"); }
        if (keyboardEvent.key === "ArrowRight") { keyboardEvent.preventDefault(); turnPage("next"); }
      });
      doc.addEventListener("click", (clickEvent) => {
        const image = (clickEvent.target as Element | null)?.closest("img") as HTMLImageElement | null;
        if (!image?.currentSrc && !image?.src) return;
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        setZoomImage({ src: image.currentSrc || image.src, alt: image.alt || "" });
      });
      void narration.continueAfterLoad();
    };
    const onDrawAnnotation = (event: Event) => {
      const { draw, annotation } = (event as CustomEvent<{ draw: (renderer: typeof Overlayer.highlight | typeof Overlayer.underline, options: Record<string, unknown>) => void; annotation: ReaderMark }>).detail;
      if (annotation.kind === "note") draw(Overlayer.underline, { color: "#a07354", width: 1.5, padding: 2 });
      else draw(Overlayer.highlight, { color: annotation.color ?? HIGHLIGHT_COLORS[0].value });
    };
    const onCreateOverlay = () => marksRef.current.forEach((mark) => element.addAnnotation(mark));
    const onShowAnnotation = (event: Event) => {
      const { value, range } = (event as CustomEvent<{ value: string; range: Range }>).detail;
      const mark = marksRef.current.find((item) => item.value === value);
      if (!mark) return;
      if (mark.kind === "note") {
        setActiveMarkId(mark.id);
        setNotesOpen(true);
        setDictionaryOpen(false);
        setSettingsOpen(false);
        setTocOpen(false);
        return;
      }
      const doc = range.startContainer.ownerDocument;
      if (!doc) return;
      selection.current = { value: mark.value, excerpt: mark.excerpt };
      showSelectionMenu(doc, range, undefined, undefined, mark.id);
    };

    element.addEventListener("relocate", onRelocate);
    element.addEventListener("load", onLoad);
    element.addEventListener("draw-annotation", onDrawAnnotation);
    element.addEventListener("create-overlay", onCreateOverlay);
    element.addEventListener("show-annotation", onShowAnnotation);
    const extension = book.filename.split(".").pop()?.toLowerCase();
    const fileType = extension === "epub" ? "application/epub+zip" : "application/x-mobipocket-ebook";
    const file = new File([book.file], book.filename, { type: fileType });
    element.open(file).then(async () => {
      if (cancelled) return;
      setToc(element.book?.toc ?? []);
      applySettings(element, settings);
      await element.init({ lastLocation: book.lastLocation, showTextStart: true });
      if (cancelled) return;
      setSearchReady(true);
      marksRef.current.forEach((mark) => element.addAnnotation(mark));
    }).catch((cause) => { console.error(cause); setError("This book could not be opened."); });

    return () => {
      cancelled = true;
      searchRun.current += 1;
      window.clearTimeout(saveTimer.current);
      flushProgress();
      fixedSectionFit.current?.dispose();
      fixedSectionFit.current = undefined;
      element.removeEventListener("relocate", onRelocate);
      element.removeEventListener("load", onLoad);
      element.removeEventListener("draw-annotation", onDrawAnnotation);
      element.removeEventListener("create-overlay", onCreateOverlay);
      element.removeEventListener("show-annotation", onShowAnnotation);
      element.close();
      element.remove();
    };
  }, [book.id]);

  function flushProgress() {
    const latest = latestProgress.current;
    if (!latest) return;
    latestProgress.current = undefined;
    void onProgressRef.current(latest.location, latest.progress);
  }

  async function turnPage(direction: "next" | "previous") {
    const element = view.current;
    if (!element) return;
    narration.stop();
    setSelectionMenu(undefined);
    try {
      const sections = element.book?.sections ?? [];
      const index = currentSection.current;
      const canonicalCover = element.book?.landmarks?.find((item) => item.type.includes("cover"))?.href;
      const tocCover = findTocItem(element.book?.toc ?? [], (item) => item.label.trim().toLowerCase() === "cover")?.href;
      const currentHref = sections[index]?.id?.split("#")[0];
      const trailingCoverHref = tocCover?.split("#")[0];
      if (direction === "next" && element.renderer?.atEnd && canonicalCover && currentHref === trailingCoverHref && canonicalCover.split("#")[0] !== trailingCoverHref) {
        playPageTurn(direction);
        await element.goTo(canonicalCover);
        await element.next();
        return;
      }
      if (sections[index]?.linear === "no") {
        const step = direction === "next" ? 1 : -1;
        let adjacent = index + step;
        while (adjacent >= 0 && adjacent < sections.length && sections[adjacent]?.linear === "no") adjacent += step;
        if (adjacent < 0) return flash("Beginning of book");
        if (adjacent >= sections.length) return flash("End of book");
        playPageTurn(direction);
        await element.goTo(adjacent);
        return;
      }
      // A mixed-layout EPUB is rendered by Foliate's paginator. Without this
      // section-level jump, a single fixed landscape page is counted as two
      // columns and the reader shows the same artwork twice.
      if (fixedSectionFit.current) {
        const step = direction === "next" ? 1 : -1;
        let adjacent = index + step;
        while (adjacent >= 0 && adjacent < sections.length && sections[adjacent]?.linear === "no") adjacent += step;
        if (adjacent < 0) return flash("Beginning of book");
        if (adjacent >= sections.length) return flash("End of book");
        playPageTurn(direction);
        const anchor = direction === "previous" ? () => 1 : () => 0;
        if (element.renderer?.goTo) await element.renderer.goTo({ index: adjacent, anchor });
        else await element.goTo(adjacent);
        return;
      }
      if (direction === "next" && element.renderer?.atEnd) return flash("End of book");
      if (direction === "previous" && element.renderer?.atStart) return flash("Beginning of book");
      // Start audio while this call still has the click/keyboard user activation.
      // WKWebView rejects media started after the asynchronous page turn settles.
      playPageTurn(direction);
      if (direction === "next") await element.next();
      else await element.prev();
    } catch (cause) {
      console.error(cause);
      flash(`Could not turn to the ${direction === "next" ? "next" : "previous"} page`);
    }
  }

  function playPageTurn(direction: "next" | "previous") {
    pageTurnSound.current?.play(direction, settingsRef.current.pageTurnSound);
  }

  function leaveReader() {
    narration.stop();
    window.clearTimeout(saveTimer.current);
    flushProgress();
    onClose();
  }

  function navigate(item: TocItem) {
    narration.stop();
    const canonicalCover = view.current?.book?.landmarks?.find((landmark) => landmark.type.includes("cover"))?.href;
    const target = item.label.trim().toLowerCase() === "cover" && canonicalCover ? canonicalCover : item.href;
    view.current?.goTo(target);
    setTocOpen(false);
  }
  async function seekTo(value: number) {
    narration.stop();
    setSeekPreview(value);
    try { await view.current?.goToFraction(value); }
    catch (cause) { console.error(cause); flash("Could not move to that location"); }
    finally { setSeekPreview(undefined); }
  }
  function flash(text: string) { setMessage(text); window.setTimeout(() => setMessage(undefined), 1800); }
  function showSelectionMenu(doc: Document, range: Range, clientX?: number, clientY?: number, highlightId?: string) {
    const frame = doc.defaultView?.frameElement as HTMLElement | null;
    const frameRect = frame?.getBoundingClientRect();
    const rangeRect = range.getBoundingClientRect();
    const rawX = frameRect ? frameRect.left + (clientX ?? rangeRect.left + rangeRect.width / 2) : rangeRect.left + rangeRect.width / 2;
    const rawY = frameRect ? frameRect.top + (clientY ?? rangeRect.top) : rangeRect.top;
    const x = Math.max(170, Math.min(window.innerWidth - 170, rawX));
    const y = Math.max(76, Math.min(window.innerHeight - 100, rawY));
    setSelectionMenu({ x, y, placement: y < 170 ? "below" : "above", highlightId });
  }
  async function addHighlight(color = HIGHLIGHT_COLORS[0].value) {
    if (!selection.current) return flash("Select a passage first");
    const mark: ReaderMark = { id: crypto.randomUUID(), kind: "highlight", ...selection.current, color, chapter: chapter || book.title, progress, createdAt: Date.now() };
    setMarks((current) => [mark, ...current]);
    await view.current?.addAnnotation(mark);
    view.current?.deselect();
    selection.current = undefined;
    setSelectionMenu(undefined);
    flash("Highlight saved");
  }
  async function recolorHighlight(id: string, color: string) {
    const mark = marksRef.current.find((item) => item.id === id);
    if (!mark) return;
    const updated = { ...mark, color };
    await view.current?.deleteAnnotation(mark);
    setMarks((current) => current.map((item) => item.id === id ? updated : item));
    await view.current?.addAnnotation(updated);
    setSelectionMenu(undefined);
    view.current?.deselect();
    selection.current = undefined;
  }
  function openNotes() { setSelectionMenu(undefined); setNotesOpen(true); setSettingsOpen(false); setTocOpen(false); setNarrationOpen(false); setDictionaryOpen(false); }
  function defineSelection() {
    const selected = selection.current;
    const word = dictionaryTerm(selected?.excerpt ?? "");
    if (!word) return flash("Select a single word to define");
    setDictionaryContext({ location: selected?.value || currentLocation.current, chapter: chapter || book.title, progress });
    setDictionaryWord(word);
    setDictionaryOpen(true);
    setSelectionMenu(undefined);
    setTocOpen(false);
    setSettingsOpen(false);
    setNotesOpen(false);
    setNarrationOpen(false);
    view.current?.deselect();
    selection.current = undefined;
  }
  function saveNote() {
    const note = noteDraft.trim();
    if (!note) return;
    const selected = selection.current;
    const value = selected?.value || currentLocation.current;
    if (!value) return flash("Move to a page before adding a note");
    const mark: ReaderMark = { id: crypto.randomUUID(), kind: "note", value, excerpt: selected?.excerpt ?? "", note, chapter: chapter || book.title, progress, createdAt: Date.now() };
    setMarks((current) => [mark, ...current]);
    if (selected) void view.current?.addAnnotation(mark);
    setNoteDraft("");
    view.current?.deselect();
    selection.current = undefined;
    setSelectionMenu(undefined);
    flash("Note saved");
  }
  function removeMark(id: string) {
    const mark = marksRef.current.find((item) => item.id === id);
    if (mark) view.current?.deleteAnnotation(mark);
    setMarks((current) => current.filter((item) => item.id !== id));
    setSelectionMenu(undefined);
    view.current?.deselect();
    selection.current = undefined;
  }
  function openBookSearch() {
    setSearchOpen(true);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#book-search-panel input")?.focus());
    setTocOpen(false);
    setSettingsOpen(false);
    setNotesOpen(false);
    setNarrationOpen(false);
    setDictionaryOpen(false);
    setRadioOpen(false);
    setSelectionMenu(undefined);
  }
  function closeBookSearch() {
    searchRun.current += 1;
    view.current?.clearSearch();
    setSearchOpen(false);
    setSearching(false);
  }
  async function searchBook(query: string, run: number) {
    const element = view.current;
    if (!element) return;
    const sections = element.book?.sections ?? [];
    const match = createBookMatcher(query, searchMode);
    let found: BookSearchResult[] = [];
    const passages: SemanticPassage[] = [];
    const candidates = new Map<string, BookSearchResult>();
    try {
      for (const [index, section] of sections.entries()) {
        if (run !== searchRun.current) return;
        if (section.createDocument) {
          const doc = await section.createDocument();
          if (run !== searchRun.current) return;
          const content = searchableDocument(doc);
          const label = doc.querySelector("h1, h2, h3")?.textContent?.trim() || doc.title || `Section ${index + 1}`;
          if (searchMode === "deep") {
            for (const passage of semanticPassages(content.text)) {
              const target = element.getCFI(index, content.range({ ...passage, score: 0 }));
              passages.push({ id: target, text: passage.text, lexicalScore: match(passage.text)[0]?.score });
              candidates.set(target, { id: target, target, label, pre: "", match: passage.text.replace(/\s+/g, " "), post: "" });
            }
          } else {
            for (const result of match(content.text)) {
              const target = element.getCFI(index, content.range(result));
              found.push({ id: target, target, label, score: result.score, ...searchExcerpt(content.text, result) });
            }
            found = found.slice(0, SEARCH_RESULT_LIMIT);
            setSearchResults([...found]);
          }
        }
        setSearchProgress((index + 1) / sections.length);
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
    } catch (cause) {
      if (run !== searchRun.current) return;
      console.error(cause);
      if (searchMode === "deep" && cause instanceof Error) setSearchError(cause.message);
      else if (run === searchRun.current) setSearchError("Search could not finish. Some sections may not have been searched. Try changing your search or reopening the book.");
    } finally {
      if (run === searchRun.current) setSearching(false);
    }
  }

  async function selectSearchResult(index: number) {
    const result = searchResults[index];
    if (!result) return;
    setSearchSelected(result.id);
    narration.stop();
    await view.current?.select(String(result.target));
  }
  const closePanels = () => { setTocOpen(false); setSettingsOpen(false); setNotesOpen(false); setNarrationOpen(false); setDictionaryOpen(false); setRadioOpen(false); setSelectionMenu(undefined); };
  const panelOpen = tocOpen || settingsOpen || notesOpen || narrationOpen || dictionaryOpen;
  const displayedProgress = seekPreview ?? progress;
  const displayedPercent = Math.round(displayedProgress * 100);
  const estimatedPage = locationTotal ? Math.max(1, Math.min(locationTotal, Math.round(displayedProgress * (locationTotal - 1)) + 1)) : 0;
  const displayedLayout = fixedSection ? "single" : settings.layout;

  useEffect(() => {
    const surface = host.current?.closest<HTMLElement>(".reader-app");
    if (!surface) return;
    return attachPageSwipe(surface, {
      enabled: () => !panelOpen && !searchOpen && !radioOpen && !zoomImage && !error,
      canStart: (target) => !!target.closest(".page-turn"),
      onSwipe: (direction) => {
        const next = (direction === "left") !== (view.current?.book?.dir === "rtl");
        void turnPage(next ? "next" : "previous");
      },
    });
  }, [panelOpen, searchOpen, radioOpen, zoomImage, error]);

  return <main className={`reader-app reader-theme-${settings.theme}`}>
    <div className="reader-atmosphere" aria-hidden="true" />
    <div className={`reader-volume reader-layout-${displayedLayout} ${fixedSection ? "reader-fixed-section" : ""}`}><div ref={host} className="foliate-host" />{displayedLayout === "spread" && <i className="reader-seam" aria-hidden="true" />}</div>
    <header className="reader-hud"><button className="reader-exit" onClick={leaveReader}><span>←</span> Library</button><div className="reader-location"><small title={book.title}>{book.title}</small><strong title={chapter || "Reading"}>{chapter || "Reading"}</strong></div><nav><button className="reader-search" onClick={openBookSearch} aria-label="Search book" aria-expanded={searchOpen} aria-controls="book-search-panel" title="Search book (Ctrl/Cmd+F)"><MagnifyingGlassIcon size={16} /></button><button onClick={() => { setTocOpen((open) => !open); setSettingsOpen(false); setNotesOpen(false); setNarrationOpen(false); setSelectionMenu(undefined); }}>Contents</button>{FEATURES.systemNarration && <button className={narration.status !== "idle" ? "reader-listen active" : "reader-listen"} onClick={() => { setNarrationOpen((open) => !open); setTocOpen(false); setSettingsOpen(false); setNotesOpen(false); setSelectionMenu(undefined); }}>Listen{narration.status === "playing" && <i />}</button>}<button onClick={() => addHighlight()}>Highlight</button><button onClick={openNotes}>Annotations{marks.length > 0 && <i />}</button><button className={radioOpen ? "active" : ""} onClick={() => { setRadioOpen((open) => !open); setTocOpen(false); setSettingsOpen(false); setNotesOpen(false); setNarrationOpen(false); setSelectionMenu(undefined); }}>Radio</button><button className="reader-aa" onClick={() => { setSettingsOpen((open) => !open); setTocOpen(false); setNotesOpen(false); setNarrationOpen(false); setSelectionMenu(undefined); }}>Aa</button></nav></header>
    <button className="page-turn page-turn-left" aria-label="Previous page" onClick={() => turnPage("previous")}><span>‹</span></button><button className="page-turn page-turn-right" aria-label="Next page" onClick={() => turnPage("next")}><span>›</span></button>
    {selectionMenu && <SelectionMenu state={selectionMenu} marks={marks} onHighlight={addHighlight} onRecolor={recolorHighlight} onNote={openNotes} onDefine={defineSelection} onRemove={removeMark} onClose={() => setSelectionMenu(undefined)} />}
    <BookSearchPanel open={searchOpen} query={searchQuery} mode={searchMode} onMode={setSearchMode} error={searchError} status={searchStatus} onRetry={() => setSearchRetry((value) => value + 1)} results={searchResults} activeIndex={searchResults.findIndex((result) => result.id === searchSelected)} searching={searching} progress={searchProgress} onQuery={setSearchQuery} onSelect={(index) => void selectSearchResult(index)} onClose={closeBookSearch} />
    <footer className="reader-footer"><span>{displayedPercent}%</span><div className="reader-seeker-wrap" style={{ "--seek-position": `${displayedPercent}%` } as React.CSSProperties}><span className="reader-seek-tooltip">{locationTotal ? <><strong>Page {estimatedPage}</strong><small>of {locationTotal}</small></> : <strong>{displayedPercent}%</strong>}</span><input className="reader-seeker" type="range" min="0" max="1" step="0.001" value={displayedProgress} aria-label="Book progress" aria-valuetext={locationTotal ? `Page ${estimatedPage} of ${locationTotal}` : `${displayedPercent}%`} style={{ "--range-progress": `${displayedPercent}%` } as React.CSSProperties} onChange={(event) => setSeekPreview(Number(event.target.value))} onPointerUp={(event) => seekTo(Number(event.currentTarget.value))} onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(event.key)) void seekTo(Number(event.currentTarget.value)); }} onBlur={(event) => { if (seekPreview != null) void seekTo(Number(event.currentTarget.value)); }} /></div><span>{displayedLayout === "spread" ? "Two-page" : "Single page"}</span></footer>
    <ReaderZoomControl value={settings.fontSize} min={15} max={25} onChange={(fontSize) => setSettings((current) => ({ ...current, fontSize }))} />
    <ReadingRadio open={radioOpen} onClose={() => setRadioOpen(false)} onOpen={() => { setRadioOpen(true); setTocOpen(false); setSettingsOpen(false); setNotesOpen(false); setNarrationOpen(false); setDictionaryOpen(false); setSelectionMenu(undefined); }} />
    {message && <div className="reader-message" role="status">{message}</div>}{error && <div className="reader-error">{error}<button onClick={leaveReader}>Return to library</button></div>}
    <button className={`reader-scrim ${panelOpen ? "open" : ""}`} onClick={closePanels} aria-label="Close panel" />
    <ContentsPanel open={tocOpen} toc={toc} title={book.title} onClose={() => setTocOpen(false)} onNavigate={navigate} />
    <NotesPanel open={notesOpen} marks={marks} activeMarkId={activeMarkId} draft={noteDraft} onDraft={setNoteDraft} onSave={saveNote} onClose={() => { setNotesOpen(false); setActiveMarkId(undefined); }} onGoTo={async (mark) => { narration.stop(); await view.current?.goTo(mark.value); setNotesOpen(false); setActiveMarkId(undefined); flash(mark.kind === "note" ? "Returned to note" : "Returned to highlight"); }} onRemove={removeMark} />
    <DictionaryPanel open={dictionaryOpen} word={dictionaryWord} book={book} context={dictionaryContext} onClose={() => setDictionaryOpen(false)} onSearch={setDictionaryWord} onSaved={flash} />
    <ReadingSettings open={settingsOpen} book={book} collections={collections} settings={settings} onChange={setSettings} onToggleCollection={onToggleCollection} onFinished={async (finishedAt) => { await onFinished(finishedAt); flash(finishedAt ? "Added to your finished books" : "Moved back to your library"); }} onReview={onReview} onSoundPreview={(level) => pageTurnSound.current?.play("next", level)} onClose={() => setSettingsOpen(false)} />
    {FEATURES.systemNarration && <NarrationPanel open={narrationOpen} supported={narration.supported} voices={narration.voices} voiceURI={narration.voiceURI} rate={narration.rate} status={narration.status} error={narration.error} onVoice={narration.setVoiceURI} onRate={narration.setRate} onPlay={() => void narration.start()} onPause={narration.pause} onStop={narration.stop} onClose={() => setNarrationOpen(false)} />}
    {zoomImage && <ImageZoomOverlay image={zoomImage} onClose={() => setZoomImage(undefined)} />}
  </main>;
}

function ContentsPanel({ open, toc, title, onClose, onNavigate }: { open: boolean; toc: TocItem[]; title: string; onClose: () => void; onNavigate: (item: TocItem) => void }) {
  return <aside className={`reader-panel contents-panel ${open ? "open" : ""}`}><header><div><small>CONTENTS</small><strong>{title}</strong></div><button onClick={onClose}>Done</button></header><div className="toc-list">{toc.length ? toc.map((item, index) => <TocRow key={`${item.href}-${index}`} item={item} index={index + 1} onNavigate={onNavigate} />) : <p>This book does not include a table of contents.</p>}</div></aside>;
}

function TocRow({ item, index, onNavigate }: { item: TocItem; index: number; onNavigate: (item: TocItem) => void }) {
  return <div className="toc-group"><button onClick={() => onNavigate(item)}><span>{String(index).padStart(2, "0")}</span>{item.label}</button>{item.subitems?.map((sub, subIndex) => <button className="toc-subitem" key={`${sub.href}-${subIndex}`} onClick={() => onNavigate(sub)}>{sub.label}</button>)}</div>;
}

function NotesPanel({ open, marks, activeMarkId, draft, onDraft, onSave, onClose, onGoTo, onRemove }: { open: boolean; marks: ReaderMark[]; activeMarkId?: string; draft: string; onDraft: (value: string) => void; onSave: () => void; onClose: () => void; onGoTo: (mark: ReaderMark) => void; onRemove: (id: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !activeMarkId) return;
    window.setTimeout(() => list.current?.querySelector<HTMLElement>(`[data-mark-id="${CSS.escape(activeMarkId)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 180);
  }, [open, activeMarkId]);
  return <aside className={`reader-panel notes-panel ${open ? "open" : ""}`}><header><div><small>MARGINALIA</small><strong>Annotations</strong></div><button onClick={onClose}>Done</button></header><div className="note-composer"><textarea value={draft} onChange={(event) => onDraft(event.target.value)} placeholder="Write a thought about this page…" /><button onClick={onSave} disabled={!draft.trim()}>Save note</button></div><div className="notes-list" ref={list}>{marks.length ? marks.map((mark) => <article data-mark-id={mark.id} className={`annotation-row annotation-${mark.kind} ${activeMarkId === mark.id ? "active" : ""}`} key={mark.id} style={{ "--mark-color": mark.color ?? HIGHLIGHT_COLORS[0].value } as React.CSSProperties}><button className="note-body" onClick={() => onGoTo(mark)} title={`Created ${new Date(mark.createdAt).toLocaleString()}`}><small><span>{mark.kind === "highlight" ? "Highlight" : "Note"} · {mark.chapter}</span>{mark.progress != null && <em>{Math.round(mark.progress * 100)}%</em>}</small>{mark.excerpt && <q>{mark.excerpt}</q>}{mark.note && <p>{mark.note}</p>}<span className="annotation-return">Return to passage <b>→</b></span></button><button className="note-remove" onClick={() => onRemove(mark.id)}>Remove</button></article>) : <p>Your highlights and notes will gather here.</p>}</div></aside>;
}

function SelectionMenu({ state, marks, onHighlight, onRecolor, onNote, onDefine, onRemove, onClose }: { state: SelectionMenuState; marks: ReaderMark[]; onHighlight: (color: string) => void; onRecolor: (id: string, color: string) => void; onNote: () => void; onDefine: () => void; onRemove: (id: string) => void; onClose: () => void }) {
  const existing = state.highlightId ? marks.find((mark) => mark.id === state.highlightId) : undefined;
  return <div className={`selection-menu selection-menu-${state.placement}`} style={{ left: state.x, top: state.y }} role="menu"><div className="selection-colors" aria-label="Highlight color">{HIGHLIGHT_COLORS.map((color) => <button key={color.value} className={existing?.color === color.value ? "selected" : ""} style={{ "--swatch": color.value } as React.CSSProperties} aria-label={`${existing ? "Change to" : "Highlight in"} ${color.name}`} title={color.name} onClick={() => existing ? onRecolor(existing.id, color.value) : onHighlight(color.value)} />)}</div><i className="selection-divider" /><button className="selection-action selection-define" onClick={onDefine}><span>Aa</span> Define</button><button className="selection-action" onClick={onNote}><span>＋</span> Note</button>{existing && <button className="selection-action selection-remove" onClick={() => onRemove(existing.id)}>Remove</button>}<button className="selection-close" onClick={onClose} aria-label="Close annotation menu">×</button></div>;
}

function ReadingSettings({ open, book, collections, settings, onChange, onToggleCollection, onFinished, onReview, onSoundPreview, onClose }: { open: boolean; book: BookRecord; collections: BookCollection[]; settings: ReaderSettingsState; onChange: (settings: ReaderSettingsState) => void; onToggleCollection: (collectionId: string, bookId: string) => Promise<void>; onFinished: (finishedAt?: number) => Promise<void>; onReview: () => void; onSoundPreview: (level: PageTurnSoundLevel) => void; onClose: () => void }) {
  const update = <K extends keyof ReaderSettingsState>(key: K, value: ReaderSettingsState[K]) => onChange({ ...settings, [key]: value });
  const [defaults, setDefaults] = useState<ReaderSettingsState>(readDefaultSettings);
  const hasCustomDefault = !sameSettings(defaults, DEFAULT_SETTINGS);
  const matchesDefault = sameSettings(settings, defaults);
  function saveDefaults(next?: ReaderSettingsState) {
    try { if (next) localStorage.setItem(DEFAULTS_KEY, JSON.stringify(next)); else localStorage.removeItem(DEFAULTS_KEY); } catch { /* keep the in-memory default */ }
    setDefaults(next ? { ...next } : DEFAULT_SETTINGS);
  }
  const membershipCount = collections.filter((collection) => collection.bookIds.includes(book.id)).length;
  return <aside className={`reader-panel reading-settings ${open ? "open" : ""}`}><header><div><small>APPEARANCE</small><strong>Reading settings</strong></div><button onClick={onClose}>Done</button></header><section><small>TYPEFACE</small><div className="settings-options">{(["literary", "modern", "classic"] as ReaderFont[]).map((font) => <button key={font} className={settings.font === font ? "selected" : ""} onClick={() => update("font", font)}>{font[0].toUpperCase() + font.slice(1)}</button>)}</div></section><section><small>PAGE</small><div className="theme-options">{(["paper", "sepia", "night"] as ReaderTheme[]).map((theme) => <button key={theme} className={`${theme} ${settings.theme === theme ? "selected" : ""}`} aria-label={theme} onClick={() => update("theme", theme)} />)}</div></section><section><small>LAYOUT</small><div className="layout-options"><button className={settings.layout === "single" ? "selected" : ""} onClick={() => update("layout", "single")}>Single</button><button className={settings.layout === "spread" ? "selected" : ""} onClick={() => update("layout", "spread")}>Spread</button></div></section><section><small>PAGE SOUND</small><div className="sound-options">{(["off", "soft", "full"] as PageTurnSoundLevel[]).map((sound) => <button key={sound} className={settings.pageTurnSound === sound ? "selected" : ""} onClick={() => { update("pageTurnSound", sound); onSoundPreview(sound); }}>{sound[0].toUpperCase() + sound.slice(1)}</button>)}</div></section><SettingRange label="TEXT SIZE" value={settings.fontSize} min={15} max={25} step={1} output={`${settings.fontSize}px`} onChange={(value) => update("fontSize", value)} /><SettingRange label="LINE HEIGHT" value={settings.lineHeight} min={1.4} max={2.05} step={0.05} output={settings.lineHeight.toFixed(2)} onChange={(value) => update("lineHeight", value)} />{settings.layout === "single" && <SettingRange label="PAGE WIDTH" value={settings.pageWidth} min={520} max={820} step={20} output={`${settings.pageWidth}px`} onChange={(value) => update("pageWidth", value)} />}<section className="reader-library-section"><small>LIBRARY</small><FinishedBookAction finishedAt={book.finishedAt} rating={book.rating} onChange={onFinished} onReview={onReview} /><DropdownMenu className="reader-collection-menu" placement="top" label="Add to collection" detail={membershipCount ? `In ${membershipCount} ${membershipCount === 1 ? "collection" : "collections"}` : "Choose where this book belongs"} icon={<FolderSimplePlusIcon size={15} weight="light" />} items={collections.map((collection) => ({ id: collection.id, label: collection.name, color: collection.color, selected: collection.bookIds.includes(book.id) }))} emptyText="Create a collection from the library sidebar first." onSelect={(collectionId) => onToggleCollection(collectionId, book.id)} /></section><footer className="reading-settings-defaults"><small>DEFAULT LOOK</small><p>{hasCustomDefault ? "Your saved look" : "Arrakis original"}{matchesDefault ? " · in use" : ""}</p><div><button type="button" disabled={matchesDefault} onClick={() => onChange({ ...defaults })}>Reset to default</button><button type="button" disabled={matchesDefault} onClick={() => saveDefaults(settings)}>Save as my default</button></div>{hasCustomDefault && <button type="button" className="reading-settings-original" onClick={() => { saveDefaults(undefined); onChange({ ...DEFAULT_SETTINGS }); }}>Go back to Arrakis original</button>}</footer></aside>;
}

function SettingRange({ label, value, min, max, step, output, onChange }: { label: string; value: number; min: number; max: number; step: number; output: string; onChange: (value: number) => void }) {
  const percentage = ((value - min) / (max - min)) * 100;
  return <section className="setting-range"><div><small>{label}</small><output>{output}</output></div><input type="range" min={min} max={max} step={step} value={value} style={{ "--range-progress": `${percentage}%` } as React.CSSProperties} onChange={(event) => onChange(Number(event.target.value))} /></section>;
}
