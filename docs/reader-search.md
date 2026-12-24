# Reader search

The magnifying-glass control and Ctrl/Cmd+F open the same search panel in the PDF and EPUB readers.

- **Exact phrase** searches extracted text locally, ignoring case, accents and repeated whitespace. EPUB results retain DOM ranges so selecting a result opens and selects the original passage, including text split across inline elements.
- **Deep search** embeds overlapping passages and the user's description, then ranks them by cosine similarity with a small bonus for similar wording. Results are possible matches, not generated answers. The English MiniLM model is best suited to English books. Scanned PDFs still require OCR; this feature does not perform OCR.

Deep search uses the pinned quantized [Xenova/all-MiniLM-L6-v2 model](https://huggingface.co/Xenova/all-MiniLM-L6-v2). The first search downloads approximately 24 MB of model and tokenizer files. Downloads use Hugging Face's model/CDN domains; no book text, search descriptions or embeddings are sent there. Inference runs in a dedicated worker using the bundled WASM runtime. Exact search does not load a model or create a worker.

The model is stored once in the browser Cache API under `arrakis-search-model-v1`. Book embeddings are held only in the current reader's worker and are released when the book closes. Revising a query reuses existing passage embeddings; changing the query or closing search cancels stale results between batches. The inference queue processes one job at a time. Future model changes should deliberately rotate the model cache and remove the obsolete cache, rather than accumulating versions.

The runtime assets are bundled with the app for offline reuse. Both the HTML and Tauri CSP allow local workers and WASM compilation, plus the narrowly scoped model download domains. No general JavaScript `unsafe-eval` or remote script execution is enabled.

Validation:

```sh
node scripts/check-book-search.mjs
npm run build
# Integration checks use installed Chrome and download the model on first run:
node scripts/check-reader-search.mjs
```

Browser checks should cover a description without literal matches, navigation in both formats, cancellation during indexing, cold-download failure/retry, and opening another book after blocking external network access with the model already cached.
