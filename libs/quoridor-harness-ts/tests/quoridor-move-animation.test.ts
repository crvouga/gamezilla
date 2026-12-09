import { expect, test } from 'bun:test';
import { GAME_SESSION_BOARD } from '@libs/game-session-harness-ts/game-session-moves';
import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  establishQuoridor,
  moveQuoridorPawn,
  quoridorView,
} from '@libs/quoridor-harness-ts/quoridor-actions';
import { openHarness } from './open-quoridor-harness';

async function arrivingOf(
  world: ProductHarness,
  actor: string,
  cell: string
): Promise<string | null> {
  const ui = await actorUi(world, actor);
  return ui
    .get(`${GAME_SESSION_BOARD}-action-${cell}`)
    .attribute('data-arriving');
}

test('quoridor vs-bot keeps the board mounted so pawn moves animate on both human and bot turns', async () => {
  await using s = await openHarness({ seed: 1 });
  await s.apply(establishQuoridor, { first: 'alice', second: 'bot' });
  await s.apply(moveQuoridorPawn, 'alice', 'e2');
  expect(await s.read((world) => arrivingOf(world, 'alice', 'e2'))).toBe(
    'pawn'
  );
  const afterBot = await s.until((world) => quoridorView(world, 'alice'), {
    maxMs: 5000,
    pred: (view) => view.game.actions.length === 2,
  });
  const reply = afterBot.game.actions[1];
  expect(reply).toBeDefined();
  if (reply !== undefined && reply !== 'pass') {
    const target = reply.length === 3 ? reply.slice(0, 2) : reply;
    expect(
      await s.read((world) => arrivingOf(world, 'alice', target))
    ).not.toBeNull();
  }
  await s.apply(moveQuoridorPawn, 'alice', 'e3');
  expect(await s.read((world) => arrivingOf(world, 'alice', 'e3'))).toBe(
    'pawn'
  );
}, 60_000);

test('quoridor vs-human animates own and opponent pawn moves without remounting the board', async () => {
  await using s = await openHarness({ seed: 1 });
  await s.apply(establishQuoridor, { first: 'alice', second: 'bob' });
  await s.apply(moveQuoridorPawn, 'alice', 'e2');
  expect(await s.read((world) => arrivingOf(world, 'alice', 'e2'))).toBe(
    'pawn'
  );
  await s.apply(moveQuoridorPawn, 'bob', 'e8');
  await s.until((world) => quoridorView(world, 'alice'), {
    maxMs: 5000,
    pred: (view) => view.game.actions.length === 2,
  });
  expect(await s.read((world) => arrivingOf(world, 'alice', 'e8'))).toBe(
    'pawn'
  );
  expect(await s.read((world) => arrivingOf(world, 'alice', 'e2'))).toBeNull();
}, 60_000);
