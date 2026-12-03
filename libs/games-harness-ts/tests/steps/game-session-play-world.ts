import { expect } from 'bun:test';
import { attemptGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { current, identityOf } from './game-session-set-up-world';
import { turnGameOf, view } from './game-world';

export async function offeredGameSessionDraw(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  const by = (await view(w, actor)).current?.drawOfferedBy ?? '';
  expect(by).not.toBe('');
  expect(by).not.toBe(await identityOf(w, actor));
}

export async function noGameSessionDrawOffer(w: HarnessWorld): Promise<void> {
  expect((await current(w)).drawOfferedBy).toBe('');
}

export async function refusedGameSessionMove(
  w: HarnessWorld,
  actor: string
): Promise<void> {
  const refused = turnGameOf(w).fixtures.refusedOpenings[0];
  if (refused === undefined)
    throw new Error(`${turnGameOf(w).label} names no move its rules refuse`);
  const ply = (await view(w, actor)).current?.moves.length ?? 0;
  await w.s.apply(attemptGameSession, actor, {
    operation: 'move',
    uci: refused,
    ply,
  });
}

export async function refusedGameSessionMoveReason(
  w: HarnessWorld,
  actor: string
): Promise<string> {
  const game = turnGameOf(w);
  const refused = game.fixtures.refusedOpenings[0];
  const hands = game.shared.turnGame.rules.hands;
  const deal = game.fixtures.knownDeal;
  if (refused === undefined || hands === undefined || deal === undefined)
    return 'move is illegal';
  const fen = (await view(w, actor)).current?.fen;
  if (fen === undefined) throw new Error('No game session is under way');
  const resolution = hands.resolve(fen, refused, deal.hidden);
  if (!('refusal' in resolution))
    throw new Error(
      `${game.label}: its known deal accepts refusedOpenings[0] (${refused})`
    );
  return resolution.refusal;
}
