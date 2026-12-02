export const MIN_WORD_LENGTH = 2;
export const MAX_WORD_LENGTH = 15;

export type CanonicalWords = {
  readonly words: readonly string[];
  readonly refused: readonly string[];
};

export function canonicalWords(source: string): CanonicalWords {
  const words = new Set<string>();
  const refused: string[] = [];
  for (const raw of source.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line === '') continue;
    if (/^[a-z]{2,15}$/.test(line)) words.add(line);
    else refused.push(line);
  }
  return { words: [...words].sort(compareCodeUnits), refused };
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function canonicalText(words: readonly string[]): string {
  return words.join('\n');
}

function sharedPrefix(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  for (let n = 0; n < limit; n++) if (a[n] !== b[n]) return n;
  return limit;
}

export function encodeFrontCoded(words: readonly string[]): string {
  let previous = '';
  const parts: string[] = [];
  for (const word of words) {
    const shared = Math.min(sharedPrefix(previous, word), MAX_WORD_LENGTH);
    parts.push(String.fromCharCode(65 + shared), word.slice(shared));
    previous = word;
  }
  return parts.join('');
}

function isLowercaseCode(code: number): boolean {
  return code >= 97 && code <= 122;
}

function wordEnd(artifact: string, from: number): number {
  for (let end = from; end < artifact.length; end++)
    if (!isLowercaseCode(artifact.charCodeAt(end))) return end;
  return artifact.length;
}

type FrontCodedEntry = {
  readonly word: string;
  readonly shared: number;
  readonly end: number;
};

function readEntry(
  artifact: string,
  at: number,
  previous: string
): FrontCodedEntry {
  const shared = artifact.charCodeAt(at) - 65;
  if (shared < 0 || shared > MAX_WORD_LENGTH || shared > previous.length)
    throw new Error(`malformed lexicon artifact at ${at}`);
  const end = wordEnd(artifact, at + 1);
  const word = previous.slice(0, shared) + artifact.slice(at + 1, end);
  if (word.length < MIN_WORD_LENGTH || word.length > MAX_WORD_LENGTH)
    throw new Error(`malformed lexicon word at ${at}`);
  return { word, shared, end };
}

export function forEachFrontCoded(
  artifact: string,
  visit: (word: string, shared: number) => void
): void {
  // Every entry consumes at least one character, so the artifact holds at
  // most `artifact.length` entries.
  const cursor = { at: 0, previous: '' };
  for (
    let entry = 0;
    entry < artifact.length && cursor.at < artifact.length;
    entry++
  ) {
    const next = readEntry(artifact, cursor.at, cursor.previous);
    visit(next.word, next.shared);
    cursor.previous = next.word;
    cursor.at = next.end;
  }
}

export function decodeFrontCoded(artifact: string): readonly string[] {
  const words: string[] = [];
  forEachFrontCoded(artifact, (word) => words.push(word));
  return words;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
