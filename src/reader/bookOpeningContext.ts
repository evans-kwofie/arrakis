import { BookRecord } from "../types/book";

export type OpeningContext = {
  genre?: string;
  heading: string;
  guidance: string;
  facts: string[];
  subjects: string[];
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", eng: "English", "en-us": "English · US", "en-gb": "English · UK",
  fr: "French", fra: "French", fre: "French", es: "Spanish", spa: "Spanish",
  de: "German", deu: "German", ger: "German", it: "Italian", ita: "Italian",
  ja: "Japanese", jpn: "Japanese", ko: "Korean", kor: "Korean",
  zh: "Chinese", zho: "Chinese", chi: "Chinese", ar: "Arabic", ara: "Arabic",
  ru: "Russian", rus: "Russian", pt: "Portuguese", por: "Portuguese",
};

function cleanSubjects(book: BookRecord) {
  const forbidden = `${book.title} ${book.author}`.toLocaleLowerCase();
  const values = (book.subjects ?? []).flatMap((value) => value.split(/[;,|]/));
  return [...new Set(values.map((value) => value.trim()).filter((value) => {
    const lower = value.toLocaleLowerCase();
    return value.length > 2 && value.length < 34 && !forbidden.includes(lower);
  }))].slice(0, 3);
}

function readingGuidance(subjects: string[]): [string | undefined, string, string] {
  const text = subjects.join(" ").toLocaleLowerCase();
  if (/poetry|poem|verse/.test(text)) return ["Poetry", "Read for cadence", "This kind of book rewards space between passages. Let the language set the pace."];
  if (/mystery|thriller|crime|detective|suspense/.test(text)) return ["Mystery & suspense", "Keep your own counsel", "Predictions can live in your private notes without exposing anything the book has not shown you."];
  if (/history|historical|classic|war|biograph/.test(text)) return ["History", "Keep the period close", "Names, dates and unfamiliar terms can gather as you encounter them—never ahead of your page."];
  if (/fantasy|science fiction|speculative|dystopia|myth/.test(text)) return ["Speculative fiction", "Let the world unfold", "Places and characters can gather naturally as you meet them. There is no glossary to study before you begin."];
  if (/essay|philosoph|politic|science|nonfiction|psycholog|econom|memoir/.test(text)) return ["Nonfiction", "Follow the thought", "Use highlights for the argument and notes for your response. Every thought stays attached to its source."];
  if (/romance|love stor/.test(text)) return ["Romance", "Stay with the feeling", "Let relationships and emotional turns arrive in their own time. Arrakis will keep future context out of sight."];
  if (/family|literary|contemporary|fiction|novel/.test(text)) return ["Literary fiction", "Meet it on its own terms", "Begin without a brief. The people and ideas that matter can gather around the reading as it develops."];
  return [undefined, "Begin without a brief", "Arrakis will stay out of the way. Context, definitions and notes are there only when the book makes you reach for them."];
}

export function openingContext(book: BookRecord, genreOverride?: string): OpeningContext {
  const subjects = cleanSubjects(book);
  const [derivedGenre, heading, guidance] = readingGuidance(genreOverride ? [genreOverride, ...subjects] : subjects);
  const language = book.languages?.map((value) => LANGUAGE_NAMES[value.toLocaleLowerCase()] ?? value.toLocaleUpperCase()).join(", ");
  const facts = [
    book.publishedYear ? `Published ${book.publishedYear}` : "",
    language ? `Language · ${language}` : "",
    book.publisher ? `Edition · ${book.publisher}` : "",
    book.format,
  ].filter(Boolean).slice(0, 3);
  return { genre: genreOverride || derivedGenre, heading, guidance, facts, subjects };
}

