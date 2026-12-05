import { expect } from 'bun:test';
import type { GameSessionProbe } from '@libs/game-session-harness-ts/game-session-probe';
import {
  gameSessionView,
  readGameSessionProbe,
} from '@libs/game-session-harness-ts/game-session-probe';
import {
  makeGameSessionSecretChoice,
  ownGameSessionSecretChoiceShown,
  secretChoiceOnScreen,
} from '@libs/game-session-harness-ts/game-session-secret-choice';
import { privateSetupsReaching } from '@libs/game-session-harness-ts/private-setup-reach';
import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { restoreActorConnection } from '@libs/harness-ts/actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import { present } from '../present-value';
import { current } from './game-session-set-up-world';
import { rememberGameSession, turnGameOf, view } from './game-world';
import {
  followKnownLine,
  knownLine,
  secretChoiceRounds,
  secretChoicesOf,
} from './known-line';
import { isGameSessionProbe } from './memo-guards';

export const FOUR_PEOPLE = { third: 'carol', fourth: 'dave' } as const;

const SECOND_MS = 1_000;
export const SHOWN_WITHIN_MS = 10 * SECOND_MS;

export async function sideShown(
  w: HarnessWorld,
  actor: string
): Promise<GameSide> {
  const side = (await view(w, actor)).mySide;
  if (side === null) throw new Error(`${actor} plays no side`);
  return side;
}

export async function awaitingSecretChoicesAt(
  w: HarnessWorld,
  ply: number
): Promise<void> {
  await followKnownLine(w, FOUR_PEOPLE, knownLine(w), ply);
  const game = await current(w);
  expect(game.awaiting).toEqual(game.sides);
  w.memo.set('secret-choices-round', ply);
}

export function roundPly(w: HarnessWorld): number {
  const ply = w.memo.get('secret-choices-round');
  if (typeof ply !== 'number') throw new Error('No round of secret choices');
  return ply;
}

export async function secretChoiceOf(
  w: HarnessWorld,
  actor: string,
  ply: number,
  which: 0 | 1 = 0
): Promise<string> {
  const side = await sideShown(w, actor);
  const choices = secretChoicesOf(turnGameOf(w), knownLine(w), ply, side);
  const choice = choices[which];
  if (choice === undefined)
    throw new Error(
      `${turnGameOf(w).label}: the ${side} side has no other secret choice`
    );
  return choice;
}

export async function makeSecretChoice(
  w: HarnessWorld,
  actor: string,
  commitment: string,
  ply: number
): Promise<void> {
  await w.s.apply(makeGameSessionSecretChoice, actor, {
    gameId: turnGameOf(w).shared.id,
    commitment,
    ply,
  });
}

export async function makeOwnSecretChoice(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  const ply = (await view(w, actor)).current?.moves.length ?? 0;
  const round = secretChoiceRounds(knownLine(w))
    .filter((opened) => opened <= ply)
    .at(-1);
  if (round === undefined)
    throw new Error(
      `${turnGameOf(w).label}: no round of secret choices before move ${String(ply)}`
    );
  const side =
    (await view(w, actor)).mySide ??
    present(
      gameSides(turnGameOf(w).shared.turnGame.rules)[0],
      'gameSides(turnGameOf(w).shared.turnGame.rules)[0]'
    );
  const [commitment = ''] = secretChoicesOf(
    turnGameOf(w),
    knownLine(w),
    round,
    side
  );
  w.memo.set(`secret-choice:${actor}`, commitment);
  await makeSecretChoice(w, actor, commitment, ply);
}

export function rememberedSecretChoice(
  w: HarnessWorld,
  actor: string
): string | null {
  const remembered = w.memo.get(`secret-choice:${actor}`);
  return typeof remembered === 'string' ? remembered : null;
}

export async function rememberScreen(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  w.memo.set(`screen-before:${actor}`, await w.s.read(gameSessionView, actor));
}

export function screenBefore(w: HarnessWorld, actor: string): GameSessionProbe {
  const remembered: unknown = w.memo.get(`screen-before:${actor}`);
  if (!isGameSessionProbe(remembered))
    throw new Error(`${actor}'s screen was not remembered`);
  return remembered;
}

export async function seesChosen(
  w: HarnessWorld,
  viewer: string,
  person: string
): Promise<void> {
  const side = await sideShown(w, person);
  const seen = await w.s.until((s) => gameSessionView(s, viewer), {
    pred: (shown) => shown.current?.committed.includes(side) === true,
    maxMs: SHOWN_WITHIN_MS,
  });
  expect(seen.current?.committed).toContain(side);
}

export async function seesOwnSecretChoice(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  const made = rememberedSecretChoice(w, actor);
  const shown = await w.s.until(
    (s) => ownGameSessionSecretChoiceShown(s, actor),
    {
      pred: (own) => (made === null ? own !== null : own === made),
      maxMs: SHOWN_WITHIN_MS,
    }
  );
  if (made === null) expect(shown).not.toBeNull();
  else expect(shown).toBe(made);
}

export async function seesSameSecretChoice(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  const earlier = secretChoiceOnScreen(screenBefore(w, actor));
  expect(earlier).not.toBeNull();
  expect(await w.s.read(ownGameSessionSecretChoiceShown, actor)).toBe(earlier);
}

export async function reachesNone(
  w: HarnessWorld,
  viewer: string,
  hidden: readonly (string | null)[]
): Promise<void> {
  const secret = hidden.filter((choice): choice is string => choice !== null);
  expect(secret).not.toEqual([]);
  expect(await w.s.read(privateSetupsReaching, viewer, secret)).toEqual([]);
}

export async function backOnline(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  await w.s.apply(restoreActorConnection, actor);
  await w.s.until((s) => gameSessionView(s, actor), {
    pred: (shown) => shown.connected,
    maxMs: SHOWN_WITHIN_MS,
  });
  await rememberGameSession(w);
}

export async function gameShownToOthers(
  w: HarnessWorld,
  actor: string
): Promise<GameSession> {
  for (const person of ['alice', 'bob', 'carol', 'dave', 'eve']) {
    if (person === actor || !(await w.s.read((s) => s.actors.has(person))))
      continue;
    const seen = await w.s.read(readGameSessionProbe, person);
    if (seen?.connected === true && seen.current !== null) return seen.current;
  }
  return current(w);
}
