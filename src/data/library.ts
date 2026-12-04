import { makeBook } from "foliate-js/view.js";
import { BookCollection, BookRecord } from "../types/book";

const DB_NAME = "arrakis-library";
const DB_VERSION = 3;
const STORE = "books";
const PROGRESS_STORE = "progress";
const COLLECTIONS_STORE = "collections";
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
      if (!db.objectStoreNames.contains(PROGRESS_STORE)) {
        db.createObjectStore(PROGRESS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(COLLECTIONS_STORE)) {
        db.createObjectStore(COLLECTIONS_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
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
  db.close();
  const progressById = new Map(progressRows.map((item) => [item.id, item]));
  books = books.map((book) => ({ ...book, ...progressById.get(book.id) }));
  const owned = await Promise.all(books.map(ownStoredData));
  const repaired = await Promise.all(owned.map(repairMissingCover));
  books = await Promise.all(repaired.map(repairMissingMetadata));
  return books.sort((a, b) => b.importedAt - a.importedAt);
}

export async function importBook(file: File): Promise<BookRecord> {
  const extension = file.name.split(".").pop()?.toLocaleLowerCase() ?? "";
  if (!SUPPORTED_BOOK_EXTENSIONS.has(extension)) throw new Error("Unsupported book format");
  const bytes = await file.arrayBuffer();
  if (extension === "pdf") return importPdf(file, bytes);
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
      cover: cover ?? undefined,
      coverType: coverBlob?.type,
      coverChecked: true,
      accent: accentFor(title),
      importedAt: Date.now(),
      progress: 0,
    };
    const db = await openDatabase();
    await requestResult(db.transaction(STORE, "readwrite").objectStore(STORE).put(record));
    db.close();
    return record;
  } finally {
    parsed.destroy?.();
  }
}

async function importPdf(file: File, bytes: ArrayBuffer): Promise<BookRecord> {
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
      cover,
      coverType: coverBlob?.type,
      coverChecked: true,
      accent: accentFor(title),
      importedAt: Date.now(),
      progress: 0,
    };
    const db = await openDatabase();
    await requestResult(db.transaction(STORE, "readwrite").objectStore(STORE).put(record));
    db.close();
    return record;
  } finally {
    await loaded.destroy();
  }
}

async function ownStoredData(book: BookRecord): Promise<BookRecord> {
  const fileNeedsMigration = book.file instanceof Blob;
  const coverNeedsMigration = book.cover instanceof Blob;
  if (!fileNeedsMigration && !coverNeedsMigration) return book;
  try {
    const file = fileNeedsMigration ? await (book.file as Blob).arrayBuffer() : book.file;
    const coverBlob = coverNeedsMigration ? book.cover as Blob : undefined;
    const cover = coverBlob ? await coverBlob.arrayBuffer() : book.cover;
    const migrated = {
      ...book,
      file,
      fileSize: dataSize(file),
      cover,
      coverType: coverBlob?.type || book.coverType,
    };
    const db = await openDatabase();
    await requestResult(db.transaction(STORE, "readwrite").objectStore(STORE).put(migrated));
    db.close();
    return migrated;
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
    const repaired = { ...book, cover, coverType: coverBlob?.type, coverChecked: true };
    const db = await openDatabase();
    await requestResult(db.transaction(STORE, "readwrite").objectStore(STORE).put(repaired));
    db.close();
    return repaired;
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
    const repaired = {
      ...book,
      author: authors.join(", ") || book.author,
      authors: authors.length ? authors : [book.author],
      ...metadataFields(parsed.metadata),
      metadataChecked: true,
    };
    const db = await openDatabase();
    await requestResult(db.transaction(STORE, "readwrite").objectStore(STORE).put(repaired));
    db.close();
    return repaired;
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

export async function removeBook(id: string) {
  const db = await openDatabase();
  const collections = await requestResult(
    db.transaction(COLLECTIONS_STORE).objectStore(COLLECTIONS_STORE).getAll(),
  ) as BookCollection[];
  const transaction = db.transaction([STORE, PROGRESS_STORE, COLLECTIONS_STORE], "readwrite");
  const requests: Array<Promise<unknown>> = [
    requestResult(transaction.objectStore(STORE).delete(id)),
    requestResult(transaction.objectStore(PROGRESS_STORE).delete(id)),
  ];
  for (const collection of collections) {
    if (!collection.bookIds.includes(id)) continue;
    requests.push(requestResult(transaction.objectStore(COLLECTIONS_STORE).put({
      ...collection,
      bookIds: collection.bookIds.filter((bookId) => bookId !== id),
    })));
  }
  await Promise.all(requests);
  db.close();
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
