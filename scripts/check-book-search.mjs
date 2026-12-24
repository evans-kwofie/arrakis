import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/reader/bookSearch.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } });
const { createBookMatcher, searchExcerpt, SEARCH_RESULT_LIMIT } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const matches = (query, text, mode = 'deep') => createBookMatcher(query, mode)(text);

test('exact phrases normalize case, accents and whitespace while preserving original offsets', () => {
  const text = 'An introduction. CAFÉ\n  reading ends here.';
  const [match] = matches('cafe reading', text, 'exact');
  assert.equal(text.slice(match.start, match.end), 'CAFÉ\n  reading');
  assert.equal(searchExcerpt(text, match).match, 'CAFÉ reading');
  assert.equal(matches('reading cafe', text, 'exact').length, 0);
  const decomposed = '🙂 Cafe\u0301';
  const [accent] = matches('cafe', decomposed, 'exact');
  assert.equal(decomposed.slice(accent.start, accent.end), 'Cafe\u0301');
});

test('deep search finds nearby words in any order and ignores common connecting words', () => {
  const text = 'The healed bone showed changes in its dielectric properties.';
  assert.equal(matches('dielectric healed bone', text).length, 1);
  assert.equal(matches('the properties of healed bone', text).length, 1);
  assert.equal(matches('dielectric healed bone', text, 'exact').length, 0);
});

test('deep search tolerates insertions, deletions, substitutions and transpositions', () => {
  for (const query of ['dielectrc', 'dielecttric', 'dieletric', 'dielectirc']) {
    assert.equal(matches(query, 'Measured dielectric properties.').length, 1, query);
  }
  assert.equal(matches('xyzabc', 'Measured dielectric properties.').length, 0);
});

test('deep search handles common English word forms', () => {
  for (const [query, text] of [['run', 'running'], ['study', 'studies'], ['move', 'moving'], ['move', 'moves'], ['heal', 'healed'], ['read', 'reading']]) {
    assert.equal(matches(query, text).length, 1, `${query} / ${text}`);
  }
});

test('deep search requires distinct nearby evidence for all meaningful query words', () => {
  assert.equal(matches('bone fracture', 'The bone has healed.').length, 0);
  assert.equal(matches('bone fracture', `bone ${'unrelated '.repeat(50)} fracture`).length, 0);
  assert.equal(matches('healed healer', 'healed').length, 0);
  assert.equal(matches('to be', 'To be or not to be.').length, 2);
});

test('exact wording ranks ahead of reordered and approximate matches', () => {
  const text = 'Bone was healed. A bone is heald. Healed bone.';
  const results = matches('healed bone', text);
  assert.equal(text.slice(results[0].start, results[0].end), 'Healed bone');
  assert(results[0].score > results.at(-1).score);
});

test('overlapping windows collapse to one passage and results are bounded', () => {
  assert.equal(matches('healed bone', 'The healed bone in the bone study.').length, 1);
  assert.equal(matches('bone', 'bone '.repeat(1000), 'exact').length, SEARCH_RESULT_LIMIT);
  assert.equal(matches('bone', 'bone '.repeat(1000)).length, SEARCH_RESULT_LIMIT);
  assert.equal(matches('', 'Some text').length, 0);
  assert.equal(matches('!!!', 'Some text').length, 0);
});
