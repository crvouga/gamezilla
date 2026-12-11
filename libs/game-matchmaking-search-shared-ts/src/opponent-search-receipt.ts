import {
  isJoinResult,
  isLeaveResult,
  readReceipt,
} from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';

export async function replayOpponentSearchReceipt(
  ctx: MutationCtx,
  requestId: string,
  kind: 'begin' | 'stop'
): Promise<boolean> {
  if (ctx.env.serverNow === undefined || ctx.env.rooms === undefined)
    return false;
  const input = { ownerId: ctx.env.actorId, requestId };
  if (kind === 'begin') {
    const receipt = await readReceipt(ctx.tx, input, kind, isJoinResult);
    return receipt?.outcome === 'started';
  }
  const receipt = await readReceipt(ctx.tx, input, kind, isLeaveResult);
  return receipt?.removed === true;
}
