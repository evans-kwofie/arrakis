export type BookSearchMode = "exact" | "deep";
export type TextMatch = { start: number; end: number; score: number };
export const SEARCH_RESULT_LIMIT = 200;

const commonWords = new Set("a an and are as at be been but by for from had has have he her his i in is it its of on or she that the their them they this to was were what when where which who will with you your".split(" "));
const fold = (word: string) => word.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

// Conservative English inflections. Other languages still get Unicode and typo matching.
function stem(word: string) {
  if (!/^[a-z]+$/.test(word) || word.length < 4) return word;
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (/(?:ing|ed)$/.test(word)) {
    const base = word.replace(/(?:ing|ed)$/, "");
    if (base.length < 3) return word;
    return base.replace(/([b-df-hj-np-tv-z])\1$/, "$1").replace(/e$/, "");
  }
  if (/(?:ches|shes|xes|zes|sses)$/.test(word)) return stem(word.slice(0, -2));
  if (word.endsWith("s") && !/(?:ss|us|is)$/.test(word)) return stem(word.slice(0, -1));
  return word.replace(/e$/, "");
}

function similar(a: string, b: string) {
  if (a === b) return 1;
  if (stem(a) === stem(b)) return .9;
  const limit = Math.min(a.length, b.length) >= 8 ? 2 : 1;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > limit) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let beforePrevious = previous;
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
    }
    if (Math.min(...row) > limit) return 0;
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length] <= limit ? .75 : 0;
}

function tokens(text: string) {
  return Array.from(text.matchAll(/[\p{L}\p{N}\p{M}]+/gu), (match) => ({ value: fold(match[0]), start: match.index!, end: match.index! + match[0].length }));
}

/** Map folded characters back to original UTF-16 offsets for reliable excerpts and EPUB ranges. */
function normalize(text: string) {
  let value = "";
  const starts: number[] = [], ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const end = offset + character.length;
    const folded = fold(character);
    if (!folded && /\p{M}/u.test(character) && ends.length) ends[ends.length - 1] = end;
    for (const c of folded) {
      const normalized = /\s/u.test(c) ? " " : c;
      if (normalized === " " && value.endsWith(" ")) { ends[ends.length - 1] = end; continue; }
      value += normalized;
      for (let i = 0; i < normalized.length; i += 1) { starts.push(offset); ends.push(end); }
    }
    offset = end;
  }
  return { value, starts, ends };
}

export function createBookMatcher(query: string, mode: BookSearchMode) {
  const needle = normalize(query.trim()).value;
  const allWords = [...new Set(tokens(query).map(({ value }) => value))];
  const meaningful = allWords.filter((word) => !commonWords.has(word));
  const words = meaningful.length ? meaningful : allWords;
  return (text: string): TextMatch[] => {
    if (!needle) return [];
    if (mode === "exact") {
      const normalized = normalize(text);
      const found: TextMatch[] = [];
      let offset = normalized.value.indexOf(needle);
      while (offset >= 0 && found.length < SEARCH_RESULT_LIMIT) {
        found.push({ start: normalized.starts[offset], end: normalized.ends[offset + needle.length - 1], score: 1 });
        offset = normalized.value.indexOf(needle, offset + needle.length);
      }
      return found;
    }
    if (!words.length) return [];
    const terms = tokens(text);
    const cache = new Map<string, number[]>();
    const hits = terms.flatMap((term, index) => {
      let scores = cache.get(term.value);
      if (!scores) { scores = words.map((word) => similar(word, term.value)); cache.set(term.value, scores); }
      return scores.some(Boolean) ? [{ ...term, index, scores }] : [];
    });
    const found: TextMatch[] = [];
    for (let left = 0; left < hits.length; left += 1) {
      const best = words.map(() => 0);
      for (let right = left; right < hits.length; right += 1) {
        const hit = hits[right];
        if (hit.index - hits[left].index > 36 || hit.end - hits[left].start > 320) break;
        // One word in the passage cannot satisfy two distinct remembered words.
        const candidate = hit.scores.map((score, index) => ({ score, index }))
          .filter(({ score, index }) => score > 0 && !best[index])
          .sort((a, b) => b.score - a.score)[0];
        if (candidate) best[candidate.index] = candidate.score;
        if (!best.every(Boolean)) continue;
        const start = hits[left].start, end = hit.end;
        const phrase = normalize(text.slice(start, end)).value;
        const score = phrase === needle ? 1 : best.reduce((sum, value) => sum + value, 0) / words.length * .9 - (hit.index - hits[left].index) * .002;
        const result = { start, end, score };
        const previous = found[found.length - 1];
        if (previous && start < previous.end) {
          if (score > previous.score || (score === previous.score && end - start < previous.end - previous.start)) found[found.length - 1] = result;
        } else found.push(result);
        break;
      }
    }
    return found.sort((a, b) => b.score - a.score || a.start - b.start).slice(0, SEARCH_RESULT_LIMIT);
  };
}

export function searchExcerpt(text: string, { start, end }: TextMatch) {
  return {
    pre: `${start > 54 ? "…" : ""}${text.slice(Math.max(0, start - 54), start).replace(/\s+/g, " ").trimStart()}`,
    match: text.slice(start, end).replace(/\s+/g, " "),
    post: `${text.slice(end, end + 54).replace(/\s+/g, " ").trimEnd()}${end + 54 < text.length ? "…" : ""}`,
  };
}

export function searchableDocument(doc: Document) {
  const nodes: Array<{ node: Text; start: number; end: number }> = [];
  const walker = doc.createTreeWalker(doc.body ?? doc.documentElement, 4);
  let text = "";
  let previousBlock: Element | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest("script, style, noscript, [hidden], [aria-hidden=true]")) continue;
    const block = parent.closest("p, div, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, section");
    if (text && block !== previousBlock) text += "\n";
    const start = text.length;
    text += node.nodeValue ?? "";
    nodes.push({ node: node as Text, start, end: text.length });
    previousBlock = block;
  }
  return {
    text,
    range: ({ start, end }: TextMatch) => {
      const first = nodes.find((item) => item.end > start);
      const last = nodes.find((item) => item.end >= end && item.end > item.start);
      if (!first || !last) throw new Error("Search range is outside the document");
      const range = doc.createRange();
      range.setStart(first.node, Math.max(0, start - first.start));
      range.setEnd(last.node, end - last.start);
      return range;
    },
  };
}
