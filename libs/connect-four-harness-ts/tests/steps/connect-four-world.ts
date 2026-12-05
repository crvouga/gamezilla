import type { ConnectFourSetup } from '@libs/connect-four-harness-ts/connect-four-actions';
import {
  connectFourView,
  establishConnectFour,
} from '@libs/connect-four-harness-ts/connect-four-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

export type FourWorld = Pick<HarnessWorld, 's' | 'memo'>;

export async function setupFour(
  w: FourWorld,
  options: ConnectFourSetup = {}
): Promise<void> {
  await w.s.apply(establishConnectFour, options);
  w.memo.set('connect-four-before', await w.s.read(connectFourView));
}

export async function four(w: FourWorld, actor = 'alice') {
  return w.s.read(connectFourView, actor);
}

export type FourView = Awaited<ReturnType<typeof four>>;

export function isFourView(value: unknown): value is FourView {
  return typeof value === 'object' && value !== null && 'board' in value;
}
