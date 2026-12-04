export type SavedWord = {
  id: string;
  word: string;
  phonetic?: string;
  partOfSpeech?: string;
  definition: string;
  bookId: string;
  bookTitle: string;
  location: string;
  chapter: string;
  progress?: number;
  note?: string;
  savedAt: number;
  learnedAt?: number;
};

export type SavedWordInput = Omit<SavedWord, "id" | "savedAt">;

const STORAGE_KEY = "arrakis-saved-words";
export const SAVED_WORDS_CHANGE_EVENT = "arrakis-saved-words-change";

export function listSavedWords(): SavedWord[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const words = stored ? JSON.parse(stored) as SavedWord[] : [];
    return words.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function saveWord(input: SavedWordInput): SavedWord {
  const words = listSavedWords();
  const existing = words.find((item) => item.word.toLocaleLowerCase() === input.word.toLocaleLowerCase() && item.bookId === input.bookId && item.location === input.location);
  const saved: SavedWord = existing ? { ...existing, ...input } : { ...input, id: crypto.randomUUID(), savedAt: Date.now() };
  writeWords(existing ? words.map((item) => item.id === existing.id ? saved : item) : [saved, ...words]);
  return saved;
}

export function updateSavedWord(id: string, changes: Partial<Pick<SavedWord, "note" | "learnedAt">>) {
  writeWords(listSavedWords().map((item) => item.id === id ? { ...item, ...changes } : item));
}

export function removeSavedWord(id: string) {
  writeWords(listSavedWords().filter((item) => item.id !== id));
}

export function findSavedWord(word: string, bookId: string, location: string) {
  return listSavedWords().find((item) => item.word.toLocaleLowerCase() === word.toLocaleLowerCase() && item.bookId === bookId && item.location === location);
}

function writeWords(words: SavedWord[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
  window.dispatchEvent(new Event(SAVED_WORDS_CHANGE_EVENT));
}
