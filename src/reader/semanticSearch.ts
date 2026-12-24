import { type SemanticPassage, type SemanticHit, type SemanticProgress, type SemanticRequest, type SemanticResponse } from "./semanticSearchProtocol";
export { SEMANTIC_RESULT_LIMIT, type SemanticPassage } from "./semanticSearchProtocol";

/** Overlapping passages keep context within the embedding model's token window. */
export function semanticPassages(text: string) {
  const words = Array.from(text.matchAll(/\S+/g));
  const passages: Array<{ start: number; end: number; text: string }> = [];
  let first = 0;
  while (first < words.length) {
    let last = Math.min(words.length, first + 100);
    const start = words[first].index!;
    while (last > first + 1 && words[last - 1].index! + words[last - 1][0].length - start > 800) last -= 1;
    const end = words[last - 1].index! + words[last - 1][0].length;
    if (end - start >= 12) passages.push({ start, end, text: text.slice(start, end) });
    if (last === words.length) break;
    first = Math.max(first + 1, last - 24);
  }
  return passages;
}

/** One in-memory index per open book; disposing releases its worker and embeddings. */
export class SemanticSearch {
  private worker?: Worker;
  private nextId = 0;
  private pending?: { id: number; resolve: (hits: SemanticHit[]) => void; reject: (error: Error) => void; progress: (value: SemanticProgress) => void };

  search(query: string, passages: SemanticPassage[], progress: (value: SemanticProgress) => void) {
    this.cancel();
    if (!this.worker) {
      this.worker = new Worker(new URL("./semanticSearch.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (event: MessageEvent<SemanticResponse>) => {
        const response = event.data;
        const pending = this.pending;
        if (!pending || pending.id !== response.id) return;
        if (response.type === "progress") pending.progress(response.value);
        else {
          this.pending = undefined;
          if (response.type === "results") pending.resolve(response.hits);
          else pending.reject(new Error(response.message));
        }
      };
      this.worker.onerror = () => {
        const pending = this.pending;
        this.pending = undefined;
        this.worker?.terminate();
        this.worker = undefined;
        pending?.reject(new Error("The search model could not start. Please try again."));
      };
    }
    const id = ++this.nextId;
    return new Promise<SemanticHit[]>((resolve, reject) => {
      this.pending = { id, resolve, reject, progress };
      this.worker!.postMessage({ type: "search", id, query, passages } satisfies SemanticRequest);
    });
  }

  cancel() {
    if (!this.pending) return;
    this.worker?.postMessage({ type: "cancel", id: this.pending.id } satisfies SemanticRequest);
    this.pending.reject(new DOMException("Search cancelled", "AbortError"));
    this.pending = undefined;
  }

  dispose() { this.cancel(); this.worker?.terminate(); this.worker = undefined; }
}
