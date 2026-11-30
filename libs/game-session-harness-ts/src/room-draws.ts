import type { HarnessRoomNode } from '@libs/harness-ts/composition';
import { type ProductHarness, productExtra } from '@libs/harness-ts/harness';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { readGameSessionProbe } from './game-session-probe';
import { isTurnHarnessGame } from './harness-game';
import { harnessGameAt } from './harness-game-of';

const queues = new WeakMap<HarnessRoomNode, number[]>();

export function queuedRandom(env: { readonly random: () => number }): {
  readonly random: () => number;
  readonly register: (node: HarnessRoomNode) => void;
} {
  const queue: number[] = [];
  return {
    random: () => queue.shift() ?? env.random(),
    register: (node) => queues.set(node, queue),
  };
}

export function queueRoomDraws(
  s: ProductHarness,
  draws: readonly number[]
): void {
  if (productExtra(s).http.kind === 'stack') {
    if (draws.length === 0) return;
    throw hostLimit("this host cannot choose the stack room's random draws");
  }
  const queue = queues.get(s.harness.roomNode);
  if (queue === undefined)
    throw new Error('Room random choice was not injected');
  queue.splice(0, queue.length, ...draws);
}

export async function dealKnownHandsOnStart(
  s: ProductHarness,
  actor: string,
  operation: string
): Promise<void> {
  if (operation !== 'start') return;
  const current = (await readGameSessionProbe(s, actor))?.current;
  if (current === null || current === undefined) return;
  const game = harnessGameAt(s, current.fen);
  const deal = isTurnHarnessGame(game) ? game.fixtures.knownDeal : undefined;
  if (deal !== undefined) queueRoomDraws(s, deal.draws);
}
