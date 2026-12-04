import { invoke, isTauri } from "@tauri-apps/api/core";

export type DictionaryDefinition = {
  definition: string;
  example?: string;
  synonyms: string[];
};

export type DictionaryMeaning = {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
};

export type DictionaryEntry = {
  word: string;
  phonetic?: string;
  audio?: string;
  source: "system" | "online";
  meanings: DictionaryMeaning[];
};

type ApiDefinition = { definition?: string; example?: string; synonyms?: string[] };
type ApiMeaning = { partOfSpeech?: string; definitions?: ApiDefinition[] };
type ApiEntry = {
  word?: string;
  phonetic?: string;
  phonetics?: { text?: string; audio?: string }[];
  meanings?: ApiMeaning[];
};

const cache = new Map<string, DictionaryEntry>();

export function dictionaryTerm(selection: string) {
  const cleaned = selection
    .trim()
    .replace(/^[^\p{L}]+|[^\p{L}'’\-]+$/gu, "")
    .replace(/[’']s$/iu, "");
  return cleaned.length <= 64 && /^[\p{L}]+(?:['’\-][\p{L}]+)*$/u.test(cleaned) ? cleaned : "";
}

export async function lookupWord(word: string, signal?: AbortSignal): Promise<DictionaryEntry> {
  const key = word.toLocaleLowerCase();
  const saved = cache.get(key);
  if (saved) return saved;

  if (isTauri()) {
    try {
      const definition = await invoke<string | null>("lookup_system_dictionary", { word });
      if (definition?.trim()) {
        const entry: DictionaryEntry = {
          word,
          source: "system",
          meanings: [{
            partOfSpeech: "Dictionary",
            definitions: [{ definition: definition.trim(), synonyms: [] }],
          }],
        };
        cache.set(key, entry);
        return entry;
      }
    } catch (cause) {
      console.warn("System dictionary lookup was unavailable", cause);
    }
  }

  const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal });
  if (response.status === 404) throw new Error("not-found");
  if (!response.ok) throw new Error("unavailable");
  const entries = await response.json() as ApiEntry[];
  const source = entries[0];
  if (!source) throw new Error("not-found");

  const phonetic = source.phonetic || source.phonetics?.find((item) => item.text)?.text;
  const audio = source.phonetics?.find((item) => item.audio)?.audio;
  const meanings = (source.meanings ?? []).map((meaning) => ({
    partOfSpeech: meaning.partOfSpeech ?? "meaning",
    definitions: (meaning.definitions ?? []).filter((item) => item.definition).slice(0, 3).map((item) => ({
      definition: item.definition!,
      example: item.example,
      synonyms: (item.synonyms ?? []).slice(0, 5),
    })),
  })).filter((meaning) => meaning.definitions.length).slice(0, 4);
  if (!meanings.length) throw new Error("not-found");

  const entry: DictionaryEntry = { word: source.word ?? word, phonetic, audio, source: "online", meanings };
  cache.set(key, entry);
  return entry;
}
