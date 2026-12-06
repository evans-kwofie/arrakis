import { ChangeEvent, lazy, Suspense, useEffect, useRef, useState } from "react";
import "./App.css";
import "./LongTitles.css";
import { createCollection, deleteCollection, importBook, listBooks, listCollections, saveCollection, updateBookFinishedAt, updateBookProgress, updateBookReview } from "./data/library";
import { BookCollection, BookRecord } from "./types/book";
import { FoliateReader } from "./reader/FoliateReader";
import { Library } from "./library/Library";
import { NewCollection } from "./library/CollectionCreator";
import { recordReadingActivity } from "./data/readingActivity";
import { checkReadingReminders } from "./data/readingReminders";
import { needsBookOpening, saveBookOpening } from "./data/bookOpening";
import { BookOpening } from "./reader/BookOpening";
import { AppUpdater } from "./updater/AppUpdater";
import { BookReviewDialog } from "./library/BookReviewDialog";

type Screen =
  | { name: "library" }
  | { name: "opening"; book: BookRecord }
  | { name: "reader"; book: BookRecord; openRadio?: boolean }
  | { name: "writing-projects" }
  | { name: "writing-studio"; projectId: string };

const PdfReader = lazy(() => import("./reader/PdfReader").then((module) => ({ default: module.PdfReader })));
const WritingProjects = lazy(() => import("./writing/WritingProjects").then((module) => ({ default: module.WritingProjects })));
const WritingStudio = lazy(() => import("./writing/WritingStudio").then((module) => ({ default: module.WritingStudio })));

function App() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [collections, setCollections] = useState<BookCollection[]>([]);
  const [screen, setScreen] = useState<Screen>({ name: "library" });
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string>();
  const [reviewBook, setReviewBook] = useState<BookRecord>();
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingCollectionId = useRef<string | undefined>(undefined);

  useEffect(() => {
    Promise.all([listBooks(), listCollections()])
      .then(([storedBooks, storedCollections]) => { setBooks(storedBooks); setCollections(storedCollections); })
      .catch(() => setError("Your library could not be opened."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!books.length) return;
    const check = () => void checkReadingReminders(books).catch(console.error);
    check();
    const timer = window.setInterval(check, 30_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [books]);

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const collectionId = pendingCollectionId.current;
    pendingCollectionId.current = undefined;
    event.target.value = "";
    if (!files.length) return;
    setImporting(true);
    setError(undefined);
    try {
      const imported: BookRecord[] = [];
      for (const file of files) imported.push(await importBook(file));
      setBooks((current) => [...imported, ...current]);
      if (collectionId) {
        const collection = collections.find((item) => item.id === collectionId);
        if (collection) {
          const updated = { ...collection, bookIds: [...new Set([...collection.bookIds, ...imported.map((book) => book.id)])] };
          await saveCollection(updated);
          setCollections((current) => current.map((item) => item.id === collectionId ? updated : item));
        }
      }
    } catch (cause) {
      console.error(cause);
      setError("That book could not be imported. It may be damaged or unsupported.");
    } finally {
      setImporting(false);
    }
  }

  async function handleCreateCollection(input: NewCollection) {
    const collection = await createCollection(input);
    setCollections((current) => [...current, collection]);
    return collection;
  }

  async function handleToggleCollection(collectionId: string, bookId: string) {
    const collection = collections.find((item) => item.id === collectionId);
    if (!collection) return;
    const bookIds = collection.bookIds.includes(bookId)
      ? collection.bookIds.filter((id) => id !== bookId)
      : [...collection.bookIds, bookId];
    const updated = { ...collection, bookIds };
    await saveCollection(updated);
    setCollections((current) => current.map((item) => item.id === collectionId ? updated : item));
  }

  async function handleDeleteCollection(id: string) {
    await deleteCollection(id);
    setCollections((current) => current.filter((collection) => collection.id !== id));
  }

  async function handleProgress(id: string, location: string, progress: number) {
    const lastReadAt = Date.now();
    await updateBookProgress(id, location, progress, lastReadAt);
    recordReadingActivity(id, progress, lastReadAt);
    setBooks((current) => current.map((book) => book.id === id ? { ...book, lastLocation: location, progress, lastReadAt } : book));
  }

  async function handleFinished(id: string, finishedAt?: number) {
    await updateBookFinishedAt(id, finishedAt);
    setBooks((current) => current.map((book) => book.id === id ? { ...book, finishedAt } : book));
    setScreen((current) => current.name === "reader" && current.book.id === id
      ? { ...current, book: { ...current.book, finishedAt } }
      : current);
    if (finishedAt) {
      const book = books.find((item) => item.id === id) ?? (screen.name === "reader" && screen.book.id === id ? screen.book : undefined);
      if (book) setReviewBook({ ...book, finishedAt });
    } else if (reviewBook?.id === id) setReviewBook(undefined);
  }

  function openReview(id: string) {
    const book = books.find((item) => item.id === id) ?? (screen.name === "reader" && screen.book.id === id ? screen.book : undefined);
    if (book) setReviewBook(book);
  }

  async function saveReview(rating?: number, review?: string) {
    if (!reviewBook) return;
    const updated = await updateBookReview(reviewBook.id, rating, review);
    if (updated) {
      setBooks((current) => current.map((book) => book.id === updated.id ? { ...book, rating: updated.rating, review: updated.review, reviewedAt: updated.reviewedAt } : book));
      setScreen((current) => current.name === "reader" && current.book.id === updated.id ? { ...current, book: { ...current.book, rating: updated.rating, review: updated.review, reviewedAt: updated.reviewedAt } } : current);
    }
    setReviewBook(undefined);
  }

  const reviewDialog = reviewBook ? <BookReviewDialog book={reviewBook} onClose={() => setReviewBook(undefined)} onSave={saveReview} /> : null;

  if (screen.name === "writing-projects") return <><AppUpdater /><Suspense fallback={<main className="reader-loading-shell">Opening Writing Desk…</main>}><WritingProjects onBack={() => setScreen({ name: "library" })} onOpen={(projectId) => setScreen({ name: "writing-studio", projectId })} /></Suspense></>;
  if (screen.name === "writing-studio") return <><AppUpdater /><Suspense fallback={<main className="reader-loading-shell">Opening manuscript…</main>}><WritingStudio projectId={screen.projectId} onBack={() => setScreen({ name: "writing-projects" })} /></Suspense></>;

  async function closeReader() {
    setScreen({ name: "library" });
    try {
      setBooks(await listBooks());
    } catch (cause) {
      console.error(cause);
      setError("Your library could not be refreshed.");
    }
  }

  function beginImport(collectionId?: string) {
    pendingCollectionId.current = collectionId;
    fileInput.current?.click();
  }

  function openBook(book: BookRecord, location?: string) {
    const requestedBook = location ? { ...book, lastLocation: location } : book;
    setScreen(needsBookOpening(book, location) ? { name: "opening", book } : { name: "reader", book: requestedBook });
  }

  if (screen.name === "opening") return <><AppUpdater />{reviewDialog}<BookOpening book={screen.book} onBack={() => setScreen({ name: "library" })} onBegin={({ genre, intention, pace, atmosphere }) => {
    saveBookOpening({ bookId: screen.book.id, genre, intention, pace, atmosphere });
    setScreen({ name: "reader", book: screen.book, openRadio: atmosphere === "radio" });
  }} /></>;

  if (screen.name === "reader") {
    if (screen.book.format === "PDF") return <><AppUpdater />{reviewDialog}<Suspense fallback={<main className="reader-loading-shell">Opening PDF…</main>}><PdfReader book={screen.book} initialRadioOpen={screen.openRadio} onFinished={(finishedAt) => handleFinished(screen.book.id, finishedAt)} onReview={() => openReview(screen.book.id)} onClose={closeReader} onProgress={(location, progress) => handleProgress(screen.book.id, location, progress)} /></Suspense></>;
    return <><AppUpdater />{reviewDialog}<FoliateReader book={screen.book} collections={collections} initialRadioOpen={screen.openRadio} onToggleCollection={handleToggleCollection} onFinished={(finishedAt) => handleFinished(screen.book.id, finishedAt)} onReview={() => openReview(screen.book.id)} onClose={closeReader} onProgress={(location, progress) => handleProgress(screen.book.id, location, progress)} /></>;
  }

  return <><AppUpdater />{reviewDialog}<Library books={books} collections={collections} loading={loading} importing={importing} error={error} fileInput={fileInput} onFiles={handleFiles} onImport={beginImport} onOpen={openBook} onWriting={() => setScreen({ name: "writing-projects" })} onCreateCollection={handleCreateCollection} onDeleteCollection={handleDeleteCollection} /></>;
}

export default App;
