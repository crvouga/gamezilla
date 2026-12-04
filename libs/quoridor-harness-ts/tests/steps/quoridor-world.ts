import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  establishQuoridor,
  type QuoridorSetup,
  quoridorView,
} from '@libs/quoridor-harness-ts/quoridor-actions';
import { isObjectRecord } from '@libs/quoridor-harness-ts/quoridor-json-shape';

export type QuoridorWorld = Pick<HarnessWorld, 's' | 'memo'>;
type QuoridorBoard = Awaited<ReturnType<typeof viewQuoridor>>;

const BEFORE_KEY = 'quoridor-before';

function isQuoridorBoard(value: unknown): value is QuoridorBoard {
  if (!isObjectRecord(value) || !('current' in value)) return false;
  const { game } = value;
  if (!isObjectRecord(game)) return false;
  const { pawns, walls, remaining } = game;
  return (
    Array.isArray(pawns) && Array.isArray(walls) && Array.isArray(remaining)
  );
}

export async function setupQuoridor(
  w: QuoridorWorld,
  options: QuoridorSetup = {}
) {
  await w.s.apply(establishQuoridor, options);
  w.memo.set(BEFORE_KEY, await w.s.read(quoridorView));
}
export function viewQuoridor(w: QuoridorWorld, actor = 'alice') {
  return w.s.read(quoridorView, actor);
}
export function quoridorBefore(w: QuoridorWorld): QuoridorBoard {
  const before = w.memo.get(BEFORE_KEY);
  if (!isQuoridorBoard(before))
    throw new Error('no Quoridor board was remembered before this step');
  return before;
}
