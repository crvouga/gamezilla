import { parseFen } from '@pkgs/chess-rules-shared-ts/fen';
import { parseUci } from '@pkgs/chess-rules-shared-ts/uci';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState, useKvOptional } from '@pkgs/kv-root-client-ts/solid';
import { jsonKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import type { PracticeLine } from '@pkgs/turn-game-shared-ts/game-presentation';
import { createSignal } from 'solid-js';
import { play, type StudyMove } from './study-lines';

export type StudyPath = Pick<PracticeLine, 'position' | 'actions'>;
export type Entry = StudyPath & {
  readonly result: 'branch' | 'retry' | 'solved';
};
const LIMIT = 48;
export const MAX_PLIES = 64;

function isEntry(value: unknown): value is Entry {
  if (
    !value ||
    typeof value !== 'object' ||
    !('result' in value) ||
    !('position' in value) ||
    !('actions' in value)
  )
    return false;
  const { position, actions, result } = value;
  return (
    (result === 'branch' || result === 'retry' || result === 'solved') &&
    validPosition(position) &&
    validActions(actions)
  );
}
function validPosition(position: unknown) {
  return (
    typeof position === 'string' &&
    position.length <= 128 &&
    parseFen(position).ok
  );
}
function validActions(actions: unknown) {
  return (
    Array.isArray(actions) &&
    actions.length > 0 &&
    actions.length <= MAX_PLIES &&
    actions.every(
      (a: unknown) =>
        typeof a === 'string' && a.length <= 5 && parseUci(a) !== null
    )
  );
}

export function isBook(value: unknown): value is readonly Entry[] {
  return Array.isArray(value) && value.length <= LIMIT && value.every(isEntry);
}

export function sameLine(a: StudyPath, b: StudyPath): boolean {
  return (
    a.position === b.position && a.actions.join(' ') === b.actions.join(' ')
  );
}

function startsWith(path: StudyPath, prefix: StudyPath): boolean {
  return (
    path.position === prefix.position &&
    prefix.actions.every((action, i) => path.actions[i] === action)
  );
}

export function remember(
  book: readonly Entry[],
  entry: Entry
): readonly Entry[] {
  if (
    entry.result === 'branch' &&
    book.some((item) => item.result === 'branch' && startsWith(item, entry))
  )
    return book;
  const keep = book.filter((item) => {
    if (entry.result === 'branch')
      return item.result !== 'branch' || !startsWith(entry, item);
    return item.result === 'branch' || !sameLine(item, entry);
  });
  const { position, actions, result } = entry;
  return [{ position, actions, result }, ...keep].slice(0, LIMIT);
}

export function continuations(
  book: readonly Entry[],
  path: StudyPath,
  fen: string
): StudyMove[] {
  const choices = new Set<string>();
  for (const branch of book) {
    if (branch.result !== 'branch' || !startsWith(branch, path)) continue;
    const action = branch.actions[path.actions.length];
    if (action) choices.add(action);
  }
  return [...choices].flatMap((action) => play(fen, action) ?? []);
}

export function useStudyBook() {
  const persistent = useKvOptional() !== undefined;
  const [ready, setReady] = createSignal(!persistent);
  const [entries, write] = createKvState<readonly Entry[]>({
    key: asKeyword('chess.study/lines-v1'),
    default: [],
    codec: jsonKvCodec(asKeyword('chess.study/entries'), isBook),
    onHydrated: () => setReady(true),
  });
  return {
    entries,
    ready,
    persistent,
    save: (entry: Entry) => {
      const current = entries();
      const next = remember(current, entry);
      if (next !== current) write(next);
    },
    remove: (entry: Entry) =>
      write((book) => book.filter((item) => item !== entry)),
    result: (line: StudyPath) =>
      entries().find((item) => item.result !== 'branch' && sameLine(item, line))
        ?.result,
  };
}
export type StudyBook = ReturnType<typeof useStudyBook>;
