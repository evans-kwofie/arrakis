import { makeBook } from "foliate-js/view.js";
import { BookCollection, BookRecord } from "../types/book";
import { applyShelfOrder } from "./shelfOrder";
import { deleteReadingPlansForBook } from "./readingPlans";

const DB_NAME = "arrakis-library";
const DB_VERSION = 5;
const STORE = "books";
const PROGRESS_STORE = "progress";
const COLLECTIONS_STORE = "collections";
const SETTINGS_STORE = "settings";
const DEFAULT_COLLECTION_COLOR = "#a8734c";
const SUPPORTED_BOOK_EXTENSIONS = new Set(["epub", "mobi", "azw", "azw3", "pdf"]);
type ProgressRecord = { id: string; lastLocation?: string; lastReadAt?: number; finishedAt?: number; progress: number };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("importedAt", "importedAt");
      }
      const books = request.transaction!.objectStore(STORE);
      // Non-unique because older libraries may already contain duplicate files.
      if (!books.indexNames.contains("contentHash")) books.createIndex("contentHash", "contentHash");
      if (!books.indexNames.contains("fileSize")) books.createIndex("fileSize", "fileSize");
      if (!db.objectStoreNames.contains(PROGRESS_STORE)) {
        db.createObjectStore(PROGRESS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(COLLECTIONS_STORE)) {
        db.createObjectStore(COLLECTIONS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) db.createObjectStore(SETTINGS_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listBooks(): Promise<BookRecord[]> {
  const db = await openDatabase();
  let books = await requestResult(db.transaction(STORE).objectStore(STORE).getAll()) as BookRecord[];
  const progressRows = await requestResult(
    db.transaction(PROGRESS_STORE).objectStore(PROGRESS_STORE).getAll(),
  ) as ProgressRecord[];
  const order = await requestResult(db.transaction(SETTINGS_STORE).objectStore(SETTINGS_STORE).get("shelf-order")) as { ids: string[] } | undefined;
  db.close();
  const progressById = new Map(progressRows.map((item) => [item.id, item]));
  books = books.map((book) => ({ ...book, ...progressById.get(book.id) }));
  const owned = await Promise.all(books.map(ownStoredData));
  const repaired = await Promise.all(owned.map(repairMissingCover));
  books = await Promise.all(repaired.map(repairMissingMetadata));
  return applyShelfOrder(books, order?.ids ?? []);
}

export type BookImportResult = { book: BookRecord; alreadyExists: boolean };

export async function importBook(file: File): Promise<BookRecord> {
  return (await importBookWithStatus(file)).book;
}

export async function importBookWithStatus(file: File): Promise<BookImportResult> {
  const extension = file.name.split(".").pop()?.toLocaleLowerCase() ?? "";
  if (!SUPPORTED_BOOK_EXTENSIONS.has(extension)) throw new Error("Unsupported book format");
  const bytes = await file.arrayBuffer();
  const contentHash = await hashBook(bytes);
  let existing = await findOrInsertBook(contentHash);
  if (existing) return existing;
  await fingerprintLegacyBooks(bytes.byteLength);
  existing = await findOrInsertBook(contentHash);
  if (existing) return existing;
  if (extension === "pdf") return importPdf(file, bytes, contentHash);
  const parsed = await makeBook(new File([bytes], file.name, { type: file.type || "application/epub+zip" }));
  try {
    const title = formatValue(parsed.metadata?.title) || file.name.replace(/\.[^.]+$/, "");
    const authors = formatList(parsed.metadata?.author);
    const author = authors.join(", ") || "Unknown author";
    const coverBlob = await parsed.getCover?.() ?? undefined;
    const cover = coverBlob ? await coverBlob.arrayBuffer() : undefined;
    const record: BookRecord = {
      id: crypto.randomUUID(),
      title,
      author,
      authors,
      ...metadataFields(parsed.metadata),
      metadataChecked: true,
      filename: file.name,
      format: file.name.split(".").pop()?.toUpperCase() ?? "BOOK",
      file: bytes,
      fileSize: bytes.byteLength,
      contentHash,
      cover: cover ?? undefined,
      coverType: coverBlob?.type,
      coverChecked: true,
      accent: accentFor(title),
      importedAt: Date.now(),
      progress: 0,
    };
    return (await findOrInsertBook(contentHash, record))!;
  } finally {
    parsed.destroy?.();
  }
}

async function importPdf(file: File, bytes: ArrayBuffer, contentHash: string): Promise<BookImportResult> {
  const { loadPdf, pdfCover } = await import("../pdf/pdf");
  const loaded = await loadPdf(bytes);
  const { document } = loaded;
  try {
    const { info } = await document.getMetadata();
    const details = info as Record<string, unknown>;
    const title = formatValue(details.Title) || file.name.replace(/\.pdf$/i, "");
    const authors = formatList(details.Author);
    const coverBlob = await pdfCover(document);
    const cover = coverBlob ? await coverBlob.arrayBuffer() : undefined;
    const published = formatValue(details.CreationDate);
    const year = published.match(/(?:D:)?(1[5-9]\d{2}|20\d{2}|21\d{2})/)?.[1];
    const record: BookRecord = {
      id: crypto.randomUUID(),
      title,
      author: authors.join(", ") || "Unknown author",
      authors,
      publisher: formatContributor(details.Producer) || undefined,
      subjects: formatList(details.Subject ?? details.Keywords),
      publishedYear: year ? Number(year) : undefined,
      metadataChecked: true,
      filename: file.name,
      format: "PDF",
      file: bytes,
      fileSize: bytes.byteLength,
      contentHash,
      cover,
      coverType: coverBlob?.type,
      coverChecked: true,
      accent: accentFor(title),
      importedAt: Date.now(),
      progress: 0,
    };
    return (await findOrInsertBook(contentHash, record))!;
  } finally {
    await loaded.destroy();
  }
}

async function hashBook(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function fingerprintLegacyBooks(fileSize: number) {
  const db = await openDatabase();
  try {
    const candidates = await requestResult(db.transaction(STORE).objectStore(STORE).index("fileSize").getAll(fileSize)) as BookRecord[];
    for (const book of candidates) {
      if (book.contentHash) continue;
      const bytes = book.file instanceof Blob ? await book.file.arrayBuffer() : book.file;
      const contentHash = await hashBook(bytes);
      // Hash outside the transaction, then update only the hash on the latest
      // row so concurrent reviews, metadata repairs, and deletions are preserved.
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Could not identify the stored book"));
        const store = tx.objectStore(STORE);
        const request = store.get(book.id);
        request.onsuccess = () => {
          const current = request.result as BookRecord | undefined;
          if (current && !current.contentHash) store.put({ ...current, contentHash });
        };
      });
    }
  } finally { db.close(); }
}

// Checking and inserting share one transaction, preventing simultaneous imports
// in separate windows from creating two records for the same file.
async function findOrInsertBook(contentHash: string, candidate?: BookRecord): Promise<BookImportResult | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE, PROGRESS_STORE], candidate ? "readwrite" : "readonly");
      const matches: BookRecord[] = [];
      let inserted = false;
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Could not import the book"));
      tx.oncomplete = () => {
        // Reuse the most recently read copy when legacy duplicates exist. Keep
        // every old record intact: its annotations and references may differ.
        matches.sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0) || b.progress - a.progress || a.importedAt - b.importedAt || a.id.localeCompare(b.id));
        resolve(matches[0] ? { book: matches[0], alreadyExists: !inserted } : undefined);
      };
      const store = tx.objectStore(STORE);
      const request = store.index("contentHash").getAll(contentHash);
      request.onsuccess = () => {
        const books = request.result as BookRecord[];
        if (!books.length && candidate) { store.add(candidate); matches.push(candidate); inserted = true; }
        for (const book of books) {
          const progress = tx.objectStore(PROGRESS_STORE).get(book.id);
          progress.onsuccess = () => matches.push({ ...book, ...progress.result });
        }
      };
    });
  } finally { db.close(); }
}

async function saveBookRepair(id: string, fields: Partial<BookRecord>) {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Could not repair the stored book"));
      const store = tx.objectStore(STORE);
      const request = store.get(id);
      request.onsuccess = () => {
        // Repairs can race fingerprinting or reviews during import. Never put
        // the stale whole record back or resurrect a concurrently removed book.
        if (request.result) store.put({ ...request.result, ...fields });
      };
    });
  } finally { db.close(); }
}

async function ownStoredData(book: BookRecord): Promise<BookRecord> {
  const fileNeedsMigration = book.file instanceof Blob;
  const coverNeedsMigration = book.cover instanceof Blob;
  if (!fileNeedsMigration && !coverNeedsMigration) return book;
  try {
    const file = fileNeedsMigration ? await (book.file as Blob).arrayBuffer() : book.file;
    const coverBlob = coverNeedsMigration ? book.cover as Blob : undefined;
    const cover = coverBlob ? await coverBlob.arrayBuffer() : book.cover;
    const fields = {
      file,
      fileSize: dataSize(file),
      cover,
      coverType: coverBlob?.type || book.coverType,
    };
    await saveBookRepair(book.id, fields);
    return { ...book, ...fields };
  } catch (cause) {
    console.warn("Could not migrate legacy book data into app-owned storage", cause);
    return book;
  }
}

async function repairMissingCover(book: BookRecord): Promise<BookRecord> {
  if (book.cover || book.coverChecked || !dataSize(book.file)) return book;
  let parsed: Awaited<ReturnType<typeof makeBook>> | undefined;
  try {
    const file = new File([book.file], book.filename, { type: mimeFor(book.filename) });
    parsed = await makeBook(file);
    const coverBlob = await parsed.getCover?.() ?? undefined;
    const cover = coverBlob ? await coverBlob.arrayBuffer() : undefined;
    const fields = { cover, coverType: coverBlob?.type, coverChecked: true };
    await saveBookRepair(book.id, fields);
    return { ...book, ...fields };
  } catch (cause) {
    console.warn("Could not restore cover artwork", cause);
    return book;
  } finally {
    parsed?.destroy?.();
  }
}

async function repairMissingMetadata(book: BookRecord): Promise<BookRecord> {
  if (book.metadataChecked || !dataSize(book.file)) return book;
  let parsed: Awaited<ReturnType<typeof makeBook>> | undefined;
  try {
    parsed = await makeBook(new File([book.file], book.filename, { type: mimeFor(book.filename) }));
    const authors = formatList(parsed.metadata?.author);
    const fields = {
      author: authors.join(", ") || book.author,
      authors: authors.length ? authors : [book.author],
      ...metadataFields(parsed.metadata),
      metadataChecked: true,
    };
    await saveBookRepair(book.id, fields);
    return { ...book, ...fields };
  } catch (cause) {
    console.warn("Could not recover book metadata", cause);
    return book;
  } finally {
    parsed?.destroy?.();
  }
}

export async function updateBookProgress(id: string, lastLocation: string, progress: number, lastReadAt = Date.now()) {
  const db = await openDatabase();
  const store = db.transaction(PROGRESS_STORE).objectStore(PROGRESS_STORE);
  const current = await requestResult(store.get(id)) as ProgressRecord | undefined;
  await requestResult(
    db.transaction(PROGRESS_STORE, "readwrite").objectStore(PROGRESS_STORE)
      .put({ ...current, id, lastLocation, progress, lastReadAt }),
  );
  db.close();
}

export async function updateBookFinishedAt(id: string, finishedAt?: number) {
  const db = await openDatabase();
  const current = await requestResult(db.transaction(STORE).objectStore(STORE).get(id)) as BookRecord | undefined;
  if (current) await requestResult(
    db.transaction(STORE, "readwrite").objectStore(STORE).put({ ...current, finishedAt }),
  );
  db.close();
}

export async function updateBookReview(id: string, rating?: number, review?: string) {
  const db = await openDatabase();
  const current = await requestResult(db.transaction(STORE).objectStore(STORE).get(id)) as BookRecord | undefined;
  const normalizedReview = review?.trim() || undefined;
  const updated = current ? {
    ...current,
    rating,
    review: normalizedReview,
    reviewedAt: rating || normalizedReview ? Date.now() : undefined,
  } : undefined;
  if (updated) await requestResult(db.transaction(STORE, "readwrite").objectStore(STORE).put(updated));
  db.close();
  return updated;
}

export async function listCollections(): Promise<BookCollection[]> {
  const db = await openDatabase();
  const collections = await requestResult(
    db.transaction(COLLECTIONS_STORE).objectStore(COLLECTIONS_STORE).getAll(),
  ) as BookCollection[];
  db.close();
  return collections
    .map((collection) => ({
      ...collection,
      description: collection.description ?? "",
      color: collection.color ?? DEFAULT_COLLECTION_COLOR,
    }))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function createCollection({ name, description, color }: { name: string; description: string; color: string }): Promise<BookCollection> {
  const collection: BookCollection = {
    id: crypto.randomUUID(),
    name: name.trim(),
    description: description.trim(),
    color: color || DEFAULT_COLLECTION_COLOR,
    bookIds: [],
    createdAt: Date.now(),
  };
  const db = await openDatabase();
  await requestResult(db.transaction(COLLECTIONS_STORE, "readwrite").objectStore(COLLECTIONS_STORE).put(collection));
  db.close();
  return collection;
}

export async function saveCollection(collection: BookCollection) {
  const db = await openDatabase();
  await requestResult(db.transaction(COLLECTIONS_STORE, "readwrite").objectStore(COLLECTIONS_STORE).put(collection));
  db.close();
}

export async function deleteCollection(id: string) {
  const db = await openDatabase();
  await requestResult(db.transaction(COLLECTIONS_STORE, "readwrite").objectStore(COLLECTIONS_STORE).delete(id));
  db.close();
}

export type MembershipChange = { collectionId: string; add?: string[]; remove?: string[] };

// Applies every change in one transaction against the stored collections, so a
// move (add to one, remove from another) never half-succeeds.
export async function updateCollectionMembership(changes: MembershipChange[]): Promise<BookCollection[]> {
  const db = await openDatabase();
  try {
    return await new Promise<BookCollection[]>((resolve, reject) => {
      const tx = db.transaction(COLLECTIONS_STORE, "readwrite");
      const store = tx.objectStore(COLLECTIONS_STORE);
      const updated = new Map<string, BookCollection>();
      tx.oncomplete = () => resolve([...updated.values()]);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("The collection could not be updated."));
      const byCollection = new Map<string, { add: string[]; remove: Set<string> }>();
      for (const change of changes) {
        const entry = byCollection.get(change.collectionId) ?? { add: [], remove: new Set<string>() };
        entry.add.push(...(change.add ?? []));
        for (const id of change.remove ?? []) entry.remove.add(id);
        byCollection.set(change.collectionId, entry);
      }
      for (const [collectionId, { add, remove }] of byCollection) {
        const request = store.get(collectionId);
        request.onsuccess = () => {
          const collection = request.result as BookCollection | undefined;
          if (!collection) { tx.abort(); return; }
          const bookIds = [...new Set([...collection.bookIds.filter(id => !remove.has(id)), ...add.filter(id => !remove.has(id))])];
          const next = { ...collection, bookIds };
          store.put(next);
          updated.set(collectionId, next);
        };
      }
    });
  } finally { db.close(); }
}

export async function removeBook(id: string) {
  await removeBooks([id]);
}

export async function removeBooks(ids: string[]) {
  const gone = new Set(ids);
  if (!gone.size) return;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE, PROGRESS_STORE, COLLECTIONS_STORE, SETTINGS_STORE], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error(gone.size === 1 ? "The book could not be deleted." : "The books could not be deleted."));
      for (const id of gone) { tx.objectStore(STORE).delete(id); tx.objectStore(PROGRESS_STORE).delete(id); }
      const collections = tx.objectStore(COLLECTIONS_STORE);
      const request = collections.getAll();
      request.onsuccess = () => {
        for (const collection of request.result as BookCollection[]) {
          if (collection.bookIds.some(bookId => gone.has(bookId))) collections.put({ ...collection, bookIds: collection.bookIds.filter(bookId => !gone.has(bookId)) });
        }
      };
      const settings = tx.objectStore(SETTINGS_STORE);
      const order = settings.get("shelf-order");
      order.onsuccess = () => {
        if (order.result) settings.put({ ...order.result, ids: order.result.ids.filter((bookId: string) => !gone.has(bookId)) });
      };
    });
  } finally { db.close(); }
  // The original files on disk are never touched. These are Arrakis's local notes
  // and future reminders; reading history and saved vocabulary remain intact.
  for (const id of gone) {
    try {
      localStorage.removeItem(`arrakis-marks-${id}`);
      deleteReadingPlansForBook(id);
    } catch (error) { console.warn("Could not clean up a deleted book's local notes or reminders", error); }
  }
}

export async function saveShelfOrder(ids: string[]) {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SETTINGS_STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("The shelf order could not be saved."));
      tx.objectStore(SETTINGS_STORE).put({ id: "shelf-order", ids: [...new Set(ids)] });
    });
  } finally { db.close(); }
}

function dataSize(data: ArrayBuffer | Blob) {
  return data instanceof ArrayBuffer ? data.byteLength : data.size;
}

function mimeFor(filename: string) {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "application/pdf";
  if (extension === "mobi" || extension === "azw" || extension === "azw3") return "application/x-mobipocket-ebook";
  return "application/epub+zip";
}

function formatValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const first = Object.values(value as Record<string, unknown>).find((item) => typeof item === "string");
    return typeof first === "string" ? first : "";
  }
  return "";
}

function formatContributor(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatContributor).filter(Boolean).join(", ");
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return formatValue(record.name ?? record);
  }
  return "";
}

function formatList(value: unknown): string[] {
  if (value == null) return [];
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values
    .map(formatContributor)
    .flatMap((item) => item.split(/[;\n]+/))
    .map((item) => item.trim().replace(/^[,;]+|[,;]+$/g, ""))
    .filter(Boolean))];
}

function metadataFields(metadata: { publisher?: unknown; subject?: unknown; language?: unknown; published?: unknown } | undefined) {
  const published = formatValue(metadata?.published);
  const year = published.match(/\b(1[5-9]\d{2}|20\d{2}|21\d{2})\b/)?.[0];
  return {
    publisher: formatContributor(metadata?.publisher) || undefined,
    subjects: formatList(metadata?.subject),
    languages: formatList(metadata?.language),
    publishedYear: year ? Number(year) : undefined,
  };
}

function accentFor(value: string) {
  const palette = ["#a76f46", "#37565a", "#557985", "#b18d62", "#415f79", "#806b55", "#6d5d66"];
  let hash = 0;
  for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return palette[Math.abs(hash) % palette.length];
}
