import { BookRecord } from "../types/book";

export type ReadingPace = "unhurried" | "steady" | "immersive";
export type ReadingAtmosphere = "quiet" | "radio";

export type BookOpeningProfile = {
  bookId: string;
  genre?: string;
  intention: string;
  pace: ReadingPace;
  atmosphere: ReadingAtmosphere;
  startedAt: number;
  updatedAt: number;
};

const STORAGE_KEY = "arrakis-book-openings-v1";

function profiles(): Record<string, BookOpeningProfile> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); }
  catch { return {}; }
}

export function getBookOpening(bookId: string) {
  return profiles()[bookId];
}

export function saveBookOpening(profile: Omit<BookOpeningProfile, "startedAt" | "updatedAt">) {
  const current = profiles();
  const previous = current[profile.bookId];
  const now = Date.now();
  const next: BookOpeningProfile = {
    ...profile,
    startedAt: previous?.startedAt ?? now,
    updatedAt: now,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, [profile.bookId]: next }));
  return next;
}

export function needsBookOpening(book: BookRecord, requestedLocation?: string) {
  return !requestedLocation && !book.lastLocation && book.progress <= 0 && !getBookOpening(book.id);
}

