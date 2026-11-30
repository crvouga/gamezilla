import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import {
  MAX_WORD_LENGTH,
  MIN_WORD_LENGTH,
  sha256Hex,
} from './word-tiles-lexicon-codec';
import { ENABLE_SOURCE } from './word-tiles-lexicon-source';
import { buildWordTrie, trieHas, type WordTrie } from './word-tiles-trie';

export type LexiconIdentity = {
  readonly key: string;
  readonly id: string;
  readonly version: string;
  readonly words: number;
  readonly listSha256: string;
  readonly artifactSha256: string;
  readonly notice: string;
};

export type Lexicon = {
  readonly identity: LexiconIdentity;
  readonly trie: WordTrie;
  readonly has: (word: string) => boolean;
};

const ENABLE_WORDS = deferredModule(
  () => import('./word-tiles-lexicon-enable-data')
);

type LexiconEntry = {
  readonly identity: LexiconIdentity;
  readonly artifact: () => Promise<string>;
};

export const ENABLE_LEXICON: LexiconIdentity = {
  key: 'enable1.90ef7a729517',
  id: 'enable1',
  version: 'ENABLE2K',
  words: 168_551,
  listSha256:
    '90ef7a729517b2935581ee272b5c9f0530967699798fb52c84393e93479f599c',
  artifactSha256:
    'e64649d011abd1978702257604695466e6676ee46223120e9b2c7713b5f510f6',
  notice: ENABLE_SOURCE.notice,
};

const CATALOG: readonly LexiconEntry[] = [
  {
    identity: ENABLE_LEXICON,
    artifact: () => ENABLE_WORDS.load().then((data) => data.ENABLE_WORDS),
  },
];

export const DEFAULT_LEXICON_KEY = ENABLE_LEXICON.key;

export function lexiconIdentity(key: string): LexiconIdentity | null {
  return CATALOG.find((entry) => entry.identity.key === key)?.identity ?? null;
}

export function normalizeWord(input: string): string | null {
  if (input.length < MIN_WORD_LENGTH || input.length > MAX_WORD_LENGTH)
    return null;
  let word = '';
  for (let at = 0; at < input.length; at++) {
    const code = input.charCodeAt(at);
    if (code >= 65 && code <= 90) word += input[at];
    else if (code >= 97 && code <= 122) word += String.fromCharCode(code - 32);
    else return null;
  }
  return word;
}

export async function lexiconFromArtifact(
  identity: LexiconIdentity,
  artifact: string
): Promise<Lexicon> {
  const checksum = await sha256Hex(artifact);
  if (checksum !== identity.artifactSha256)
    throw new LexiconUnavailableError(
      identity.key,
      'the word list does not match its pinned checksum'
    );
  const trie = buildWordTrie(artifact);
  if (trie.words !== identity.words)
    throw new LexiconUnavailableError(
      identity.key,
      'the word list is incomplete'
    );
  return { identity, trie, has: (word) => trieHas(trie, word) };
}

export class LexiconUnavailableError extends Error {
  readonly key: string;
  constructor(key: string, reason: string) {
    super(`Word list ${key} is unavailable: ${reason}`);
    this.key = key;
  }
}

const loaded = new Map<string, Lexicon>();
const loading = new Map<string, Promise<Lexicon>>();

export function loadedLexicon(key: string): Lexicon | null {
  return loaded.get(key) ?? null;
}

export function requireLexicon(key: string): Lexicon {
  const lexicon = loaded.get(key);
  if (lexicon !== undefined) return lexicon;
  throw new LexiconUnavailableError(
    key,
    lexiconIdentity(key) === null
      ? 'it is not a known word list'
      : 'it has not loaded'
  );
}

export function loadLexicon(key: string): Promise<Lexicon> {
  const ready = loaded.get(key);
  if (ready !== undefined) return Promise.resolve(ready);
  const pending = loading.get(key);
  if (pending !== undefined) return pending;
  const entry = CATALOG.find((e) => e.identity.key === key);
  if (entry === undefined)
    return Promise.reject(
      new LexiconUnavailableError(key, 'it is not a known word list')
    );
  const load = entry
    .artifact()
    .then((artifact) => lexiconFromArtifact(entry.identity, artifact))
    .then((lexicon) => {
      loaded.set(key, lexicon);
      return lexicon;
    })
    .finally(() => loading.delete(key));
  loading.set(key, load);
  return load;
}
