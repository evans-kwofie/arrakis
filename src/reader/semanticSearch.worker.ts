import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { SEMANTIC_RESULT_LIMIT, type SemanticRequest, type SemanticResponse, type SemanticPassage } from "./semanticSearchProtocol";

// Bundle the runtime so cached models work offline, including inside Tauri.
const wasm = env.backends.onnx.wasm!;
wasm.numThreads = 1;
wasm.proxy = false;
wasm.wasmPaths = {
  mjs: new URL("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", import.meta.url).href,
  wasm: new URL("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", import.meta.url).href,
};
env.allowLocalModels = false;
env.useWasmCache = false;
env.useBrowserCache = false;
env.useCustomCache = true;
const MODEL = "Xenova/all-MiniLM-L6-v2";
const REVISION = "751bff37182d3f1213fa05d7196b954e230abad9";
// Pipeline discovery in Transformers.js also requests `main`, even when a
// revision is supplied. Resolve discovery and metadata to the same cached files.
const pinnedURL = (url: string) => url.replace(`https://huggingface.co/${MODEL}/resolve/main/`, `https://huggingface.co/${MODEL}/resolve/${REVISION}/`);
const modelCache = () => caches.open("arrakis-search-model-v1");
env.customCache = {
  match: async (request: string) => {
    const response = await (await modelCache()).match(pinnedURL(request));
    return response?.ok ? response : undefined;
  },
  put: async (request: string, response: Response) => (await modelCache()).put(pinnedURL(request), response),
};
env.fetch = async (input, init) => {
  const url = pinnedURL(String(input));
  const cache = await modelCache();
  const cached = await cache.match(url);
  if (cached) return cached;
  const response = await fetch(url, init);
  // Remember missing optional files for offline loading of this pinned revision.
  if (response.status === 404 && (!init?.method || init.method === "GET")) await cache.put(url, response.clone());
  return response;
};

let extractor: Promise<FeatureExtractionPipeline> | undefined;
let latest = 0;
let pending: Extract<SemanticRequest, { type: "search" }> | undefined;
let running = false;
const embeddings = new Map<string, { text: string; vector: number[] }>();
const send = (response: SemanticResponse) => self.postMessage(response);
const progress = (id: number, message: string, value = 0) => {
  if (latest === id) send({ id, type: "progress", value: { message, progress: value } });
};

function model(id: number) {
  progress(id, "Loading the local search model…");
  if (!extractor) {
    extractor = pipeline("feature-extraction", MODEL, {
      revision: REVISION,
      dtype: "q8",
      device: "wasm",
      progress_callback: (event) => {
        if (event.status === "progress" && event.file.endsWith(".onnx")) progress(latest, `Downloading search model… ${Math.round(event.progress)}%`, event.progress / 100);
      },
    }).catch((error) => { extractor = undefined; throw error; });
  }
  return extractor;
}

async function run(request: Extract<SemanticRequest, { type: "search" }>) {
  const { id, query, passages } = request;
  try {
    const embed = await model(id);
    if (latest !== id) return;
    const wanted = new Set(passages.map((passage) => passage.id));
    for (const key of embeddings.keys()) if (!wanted.has(key)) embeddings.delete(key);
    const missing = passages.filter(({ id, text }) => embeddings.get(id)?.text !== text);
    let indexed = passages.length - missing.length;
    for (let offset = 0; offset < missing.length; offset += 8) {
      if (latest !== id) return;
      progress(id, `Preparing passages… ${indexed} of ${passages.length}`, indexed / passages.length);
      const batch = missing.slice(offset, offset + 8);
      const output = await embed(batch.map((passage) => passage.text), { pooling: "mean", normalize: true });
      const vectors = output.tolist() as number[][];
      output.dispose();
      batch.forEach((passage, index) => embeddings.set(passage.id, { text: passage.text, vector: vectors[index] }));
      indexed += batch.length;
      // Permit cancellation between inference batches, even on a fast device.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    if (latest !== id) return;
    progress(id, "Finding passages with a similar meaning…", 1);
    const output = await embed(query, { pooling: "mean", normalize: true });
    const vector = (output.tolist() as number[][])[0];
    output.dispose();
    if (latest !== id) return;
    const scored = passages.map((passage: SemanticPassage) => {
      const stored = embeddings.get(passage.id)!.vector;
      const similarity = vector.reduce((sum, value, index) => sum + value * stored[index], 0);
      return { id: passage.id, similarity, score: similarity + (passage.lexicalScore ?? 0) * .15 };
    }).sort((a, b) => b.score - a.score);
    const threshold = Math.max(.2, (scored[0]?.similarity ?? 0) - .18);
    const hits = scored.filter((hit) => hit.similarity >= threshold).slice(0, SEMANTIC_RESULT_LIMIT).map(({ id, score }) => ({ id, score }));
    send({ id, type: "results", hits });
  } catch (error) {
    console.error("Semantic search failed", error);
    if (latest === id) send({ id, type: "error", message: "Meaning-based search could not finish. The first use needs an internet connection to download the search model. Try again, or use Exact phrase." });
  }
}

self.onmessage = (event: MessageEvent<SemanticRequest>) => {
  const request = event.data;
  if (request.type === "cancel") { if (latest === request.id) latest = -1; if (pending?.id === request.id) pending = undefined; return; }
  latest = request.id;
  pending = request;
  if (!running) void (async () => {
    running = true;
    while (pending) { const next = pending; pending = undefined; await run(next); }
    running = false;
  })();
};
