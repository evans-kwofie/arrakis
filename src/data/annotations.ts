export type ReaderMark = {
  id: string;
  kind: "highlight" | "note";
  value: string;
  excerpt: string;
  note?: string;
  color?: string;
  chapter: string;
  progress?: number;
  createdAt: number;
};

function storageKey(bookId: string) {
  return `arrakis-marks-${bookId}`;
}

export function listBookAnnotations(bookId: string): ReaderMark[] {
  try {
    const stored = localStorage.getItem(storageKey(bookId));
    return stored ? JSON.parse(stored) as ReaderMark[] : [];
  } catch {
    return [];
  }
}

export function saveBookAnnotations(bookId: string, marks: ReaderMark[]) {
  localStorage.setItem(storageKey(bookId), JSON.stringify(marks));
}

export function updateBookAnnotation(bookId: string, markId: string, changes: Partial<Pick<ReaderMark, "note">>) {
  const marks = listBookAnnotations(bookId);
  const updated = marks.map((mark) => mark.id === markId ? { ...mark, ...changes } : mark);
  saveBookAnnotations(bookId, updated);
}
