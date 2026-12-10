import { present } from '@pkgs/assert-root-shared-ts/present';
import { MAX_WORD_LENGTH, MIN_WORD_LENGTH } from './word-tiles-lexicon-codec';

export type WordTrie = {
  readonly words: number;
  readonly nodes: number;
  readonly child: (node: number, letter: number) => number;
  readonly terminal: (node: number) => boolean;
  readonly forEachChild: (
    node: number,
    visit: (letter: number, child: number) => void
  ) => void;
};

export const ROOT_NODE = 0;

type TrieBuild = {
  readonly letter: Uint8Array;
  readonly terminal: Uint8Array;
  readonly firstChild: Int32Array;
  readonly nextSibling: Int32Array;
  readonly lastChild: Int32Array;
  readonly path: Int32Array;
  size: number;
  depth: number;
  words: number;
};

function sharedPrefixAt(artifact: string, at: number, depth: number): number {
  const shared = artifact.charCodeAt(at) - 65;
  if (shared < 0 || shared > MAX_WORD_LENGTH || shared > depth)
    throw new Error(`malformed lexicon artifact at ${at}`);
  return shared;
}

function appendLetter(build: TrieBuild, letter: number): void {
  const parent = present(build.path[build.depth], 'build.path[build.depth]');
  const node = build.size++;
  build.letter[node] = letter;
  const last = present(build.lastChild[parent], 'build.lastChild[parent]');
  if (last === -1) build.firstChild[parent] = node;
  else build.nextSibling[last] = node;
  build.lastChild[parent] = node;
  build.depth++;
  build.path[build.depth] = node;
}

function finishWord(build: TrieBuild, start: number, end: number): number {
  if (build.depth < MIN_WORD_LENGTH)
    throw new Error(`malformed lexicon word at ${start}`);
  build.terminal[present(build.path[build.depth], 'build.path[build.depth]')] =
    1;
  build.words++;
  return end;
}

function insertEntry(
  build: TrieBuild,
  artifact: string,
  start: number
): number {
  build.depth = sharedPrefixAt(artifact, start, build.depth);
  for (let at = start + 1; at < artifact.length; at++) {
    const code = artifact.charCodeAt(at);
    if (code < 97 || code > 122) return finishWord(build, start, at);
    if (build.depth === MAX_WORD_LENGTH)
      throw new Error(`malformed lexicon word at ${start}`);
    appendLetter(build, code - 97);
  }
  return finishWord(build, start, artifact.length);
}

export function buildWordTrie(artifact: string): WordTrie {
  const capacity = artifact.length + 1;
  const build: TrieBuild = {
    letter: new Uint8Array(capacity),
    terminal: new Uint8Array(capacity),
    firstChild: new Int32Array(capacity).fill(-1),
    nextSibling: new Int32Array(capacity).fill(-1),
    lastChild: new Int32Array(capacity).fill(-1),
    path: new Int32Array(MAX_WORD_LENGTH + 1),
    size: 1,
    depth: 0,
    words: 0,
  };
  let at = 0;
  for (let entry = 0; entry < capacity; entry++) {
    if (at >= artifact.length) break;
    at = insertEntry(build, artifact, at);
  }
  const { letter, terminal, firstChild, nextSibling, size, words } = build;
  return {
    words,
    nodes: size,
    child: (node, wanted) => {
      let c = present(firstChild[node], 'firstChild[node]');
      for (let step = 0; step < capacity && c !== -1; step++) {
        if (letter[c] === wanted) return c;
        c = present(nextSibling[c], 'nextSibling[c]');
      }
      return -1;
    },
    terminal: (node) => terminal[node] === 1,
    forEachChild: (node, visit) => {
      let c = present(firstChild[node], 'firstChild[node]');
      for (let step = 0; step < capacity && c !== -1; step++) {
        visit(present(letter[c], 'letter[c]'), c);
        c = present(nextSibling[c], 'nextSibling[c]');
      }
    },
  };
}

export function trieHas(trie: WordTrie, word: string): boolean {
  let node = ROOT_NODE;
  for (let at = 0; at < word.length; at++) {
    const code = word.charCodeAt(at) - 65;
    if (code < 0 || code > 25) return false;
    node = trie.child(node, code);
    if (node === -1) return false;
  }
  return trie.terminal(node);
}
