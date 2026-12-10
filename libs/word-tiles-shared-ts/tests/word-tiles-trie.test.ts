import { expect, test } from 'bun:test';
import {
  decodeFrontCoded,
  encodeFrontCoded,
} from '@libs/word-tiles-shared-ts/word-tiles-lexicon-codec';
import { ENABLE_WORDS } from '@libs/word-tiles-shared-ts/word-tiles-lexicon-enable-data';
import {
  buildWordTrie,
  ROOT_NODE,
  trieHas,
} from '@libs/word-tiles-shared-ts/word-tiles-trie';

function prefixCount(words: readonly string[]): number {
  const prefixes = new Set<string>();
  for (const word of words)
    for (let end = 1; end <= word.length; end++)
      prefixes.add(word.slice(0, end));
  return prefixes.size + 1;
}

test('the shipped word list builds a trie of exactly its words', () => {
  const words = decodeFrontCoded(ENABLE_WORDS);
  const trie = buildWordTrie(ENABLE_WORDS);
  expect(trie.words).toBe(words.length);
  expect(trie.nodes).toBe(prefixCount(words));
  for (const word of words)
    expect(trieHas(trie, word.toUpperCase())).toBe(true);
  expect(trieHas(trie, 'QZXJ')).toBe(false);
  expect(trieHas(trie, 'A')).toBe(false);
});

test('children are listed in word-list order and only whole words are terminal', () => {
  const trie = buildWordTrie(encodeFrontCoded(['at', 'ate', 'ax', 'be']));
  const roots: number[] = [];
  trie.forEachChild(ROOT_NODE, (letter) => roots.push(letter));
  expect(roots).toEqual([0, 1]);
  expect(trieHas(trie, 'AT')).toBe(true);
  expect(trieHas(trie, 'ATE')).toBe(true);
  expect(trieHas(trie, 'AX')).toBe(true);
  expect(trieHas(trie, 'BE')).toBe(true);
  expect(trieHas(trie, 'A')).toBe(false);
  expect(trieHas(trie, 'B')).toBe(false);
});

test('a malformed word list is refused where it goes wrong', () => {
  expect(() => buildWordTrie('Bab')).toThrow('malformed lexicon artifact at 0');
  expect(() => buildWordTrie('Aa')).toThrow('malformed lexicon word at 0');
  expect(() => buildWordTrie('Aabcdefghijklmnopq')).toThrow(
    'malformed lexicon word at 0'
  );
  expect(() => buildWordTrie('Aab1')).toThrow(
    'malformed lexicon artifact at 3'
  );
  expect(() => buildWordTrie('AabDcd')).toThrow(
    'malformed lexicon artifact at 3'
  );
});
