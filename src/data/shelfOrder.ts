import type { BookRecord } from "../types/book";

export function applyShelfOrder(books: BookRecord[], ids: string[]): BookRecord[] {
  const positions = new Map(ids.map((id, index) => [id, index]));
  return [...books].sort((a, b) => {
    const left = positions.get(a.id), right = positions.get(b.id);
    if (left !== undefined && right !== undefined) return left - right;
    // Newly imported books go first; previously arranged books keep their order.
    if (left !== undefined) return 1;
    if (right !== undefined) return -1;
    return b.importedAt - a.importedAt || a.id.localeCompare(b.id);
  });
}

// Reordering a filtered shelf changes only those slots in the full library.
export function reorderVisibleBooks(books: BookRecord[], ids: string[]): BookRecord[] {
  const byId = new Map(books.map(book => [book.id, book]));
  const selected = new Set(ids);
  if (selected.size !== ids.length || ids.some(id => !byId.has(id))) throw new Error("The shelf changed. Try moving the book again.");
  let index = 0;
  return books.map(book => selected.has(book.id) ? byId.get(ids[index++])! : book);
}
