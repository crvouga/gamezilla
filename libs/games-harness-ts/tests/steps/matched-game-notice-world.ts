import { expect } from 'bun:test';
import {
  ownerOf,
  pairOf,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import type {
  MultiplayerNoticeKind,
  ShownMultiplayerNotice,
} from '@libs/game-matchmaking-harness-ts/multiplayer-notices';
import {
  heldMultiplayerNotices,
  openMultiplayerNotice,
  shownMultiplayerNotices,
} from '@libs/game-matchmaking-harness-ts/multiplayer-notices';
import { multiplayerView } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { passMultiplayerTime } from '@libs/game-matchmaking-harness-ts/multiplayer-time';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { rememberLastKnownBoard } from './matched-game-connection';
import { pairedGame } from './paired-game';

const SECOND_MS = 1000;

export async function noticePerson(w: HarnessWorld, actor: string) {
  if (actor !== 'white' && actor !== 'black') return actor;
  const [first, second] = pairOf(w);
  const game = await w.s.until(
    async (s) => (await multiplayerView(s, first)).game,
    { pred: (seen) => seen !== null }
  );
  const firstHasFirstSide = game?.white_id === (await ownerOf(w, first));
  return (actor === 'white') === firstHasFirstSide ? first : second;
}

export type NoticeWanted = {
  readonly kind: MultiplayerNoticeKind;
  readonly opponent?: string;
  readonly unread?: boolean;
  readonly reminder?: boolean;
  readonly says?: string;
  readonly result?: string;
  readonly reason?: string | ((reason: string | null) => boolean);
  readonly flaggedSide?: string;
};

function reasonMatches(
  wanted: NoticeWanted['reason'],
  reason: string | null
): boolean {
  if (wanted === undefined) return true;
  return typeof wanted === 'function' ? wanted(reason) : reason === wanted;
}

async function matching(
  w: HarnessWorld,
  wanted: NoticeWanted
): Promise<(shown: readonly ShownMultiplayerNotice[]) => number> {
  const opponentId =
    wanted.opponent === undefined
      ? undefined
      : await ownerOf(w, await noticePerson(w, wanted.opponent));
  return (shown) =>
    shown.filter((notice) => noticeMatches(wanted, opponentId, notice)).length;
}

function isOptionalMatch<T>(expected: T | undefined, actual: T): boolean {
  return expected === undefined || expected === actual;
}

function noticeMatches(
  wanted: NoticeWanted,
  opponentId: string | undefined,
  notice: ShownMultiplayerNotice
): boolean {
  return (
    notice.kind === wanted.kind &&
    isOptionalMatch(opponentId, notice.opponentUserId) &&
    isOptionalMatch(wanted.unread, notice.unread) &&
    isOptionalMatch(wanted.reminder, notice.reminder) &&
    (wanted.says === undefined || notice.text.includes(wanted.says)) &&
    isOptionalMatch(wanted.result, notice.result) &&
    reasonMatches(wanted.reason, notice.reason) &&
    isOptionalMatch(wanted.flaggedSide, notice.flaggedSide)
  );
}

type Counted = NoticeWanted & {
  readonly count: number;
  readonly seconds: number;
};

export async function noticesWithin(
  w: HarnessWorld,
  actor: string,
  wanted: Counted
) {
  const person = await noticePerson(w, actor);
  const count = await matching(w, wanted);
  await w.s.until((s) => shownMultiplayerNotices(s, person), {
    pred: (shown) => count(shown) === wanted.count,
    maxMs: wanted.seconds * SECOND_MS,
  });
  expect(count(await w.s.read(shownMultiplayerNotices, person))).toBe(
    wanted.count
  );
}

export async function noticesAfter(
  w: HarnessWorld,
  actor: string,
  wanted: Counted
) {
  const person = await noticePerson(w, actor);
  const count = await matching(w, wanted);
  await w.s.apply(passMultiplayerTime, wanted.seconds * SECOND_MS);
  expect(count(await w.s.read(shownMultiplayerNotices, person))).toBe(
    wanted.count
  );
}

type TurnNoticeHeld = {
  readonly unread?: boolean;
  readonly reminder?: boolean;
};

export async function turnNoticeHeld(
  w: HarnessWorld,
  actor: string,
  wanted: TurnNoticeHeld
) {
  const held = (notices: readonly ShownMultiplayerNotice[]) => {
    const turn = notices.filter((notice) => notice.kind === 'turn');
    return (
      turn.length === 1 &&
      (wanted.unread === undefined || turn[0]?.unread === wanted.unread) &&
      (wanted.reminder === undefined || turn[0]?.reminder === wanted.reminder)
    );
  };
  await w.s.until((s) => heldMultiplayerNotices(s, actor), { pred: held });
  expect(held(await w.s.read(heldMultiplayerNotices, actor))).toBe(true);
}

export async function openNotice(
  w: HarnessWorld,
  actor: string,
  kind: MultiplayerNoticeKind
) {
  await rememberLastKnownBoard(w, actor);
  await w.s.apply(openMultiplayerNotice, actor, kind);
}

export function noticeGame(w: HarnessWorld): MultiplayerGame {
  return pairedGame(w);
}
