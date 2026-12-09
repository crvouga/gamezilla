import {
  readMutationPermissionSnapshot,
  requireInMutationSnapshot,
} from '@libs/permissions-shared-ts/mutation-permission-snapshot';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { PuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { z } from 'zod';
import { nextAttemptActivity } from './attempt-activity';
import { recordAttemptCompletion } from './attempt-completion';
import { advanceAttemptHistory, currentAttemptState } from './attempt-history';
import { attemptDefinition, readContentAttempt } from './attempt-store';
import {
  type AttemptPosition,
  attemptCommandSchema,
  decodeAttemptHistory,
} from './attempt-types';
import type { ContentMutationCtx } from './content-store';
import { contentGame } from './content-store';
import { contentId } from './content-types';
import { requireAttemptRules } from './create-attempt';
import { saveAttemptPosition } from './save-attempt-position';

async function loadChangeAttemptInputs(
  ctx: ContentMutationCtx,
  args: {
    readonly attemptId: string;
    readonly parentId: string;
    readonly positionId: string;
  }
) {
  const [attempt, permissions, parentRows, existingRows] = await Promise.all([
    readContentAttempt(ctx.tx, args.attemptId),
    readMutationPermissionSnapshot(ctx),
    ctx.tx.query(
      sql<AttemptPosition>`SELECT * FROM puzzle_content_positions WHERE id = ${args.parentId} AND attempt_id = ${args.attemptId} AND deleted_at IS NULL`
    ),
    ctx.tx.query(
      sql<AttemptPosition>`SELECT * FROM puzzle_content_positions WHERE id = ${args.positionId}`
    ),
  ]);
  requireInMutationSnapshot(permissions, PERMISSION.puzzlesEditAttempt, {
    puzzlePlayerId: attempt?.owner_id ?? '',
  });
  if (attempt === null)
    throw new MutationError(
      'PUZZLE_ATTEMPT_UNAVAILABLE',
      'Open one of your saved puzzle attempts.'
    );
  const parent = parentRows[0];
  if (parent === undefined)
    throw new MutationError(
      'PUZZLE_POSITION_UNAVAILABLE',
      'Open one of the kept puzzle continuations.'
    );
  const history = decodeAttemptHistory(parent.history);
  if (history === null)
    throw new MutationError(
      'PUZZLE_POSITION_INVALID',
      'Open another kept continuation. This one stays saved.'
    );
  return {
    attempt,
    parent,
    history,
    existingPosition: existingRows[0] ?? null,
  };
}

export const changePuzzleAttemptMutation = (
  puzzleContents: PuzzleContentCatalog
) =>
  defineMutation({
    name: 'changePuzzleAttempt',
    retainRowsOnRejection: true,
    args: z
      .object({
        attemptId: contentId,
        parentId: contentId,
        positionId: contentId,
        command: attemptCommandSchema,
      })
      .strict(),
    async run(baseCtx, args) {
      const ctx: ContentMutationCtx = { ...baseCtx, puzzleContents };
      const { attempt, parent, history, existingPosition } =
        await loadChangeAttemptInputs(ctx, args);
      const [definition, activityOrder] = await Promise.all([
        attemptDefinition(ctx, attempt),
        nextAttemptActivity(ctx.tx, attempt.owner_id),
      ]);
      const game = contentGame(ctx.puzzleContents, attempt.game_id);
      requireAttemptRules(game, attempt.rules_version);
      const next = advanceAttemptHistory({
        game,
        definition,
        history,
        command: args.command,
      });
      const state = currentAttemptState(next);
      const validation = game.rules.validateState(definition, state);
      if (!validation.valid)
        throw new MutationError(
          'PUZZLE_POSITION_INVALID',
          validation.issues[0]?.message ?? 'Choose another kept position.'
        );
      await saveAttemptPosition(ctx, {
        attempt,
        positionId: args.positionId,
        parentId: parent.id,
        history: JSON.stringify(next),
        onConflict: 'keep',
        existingPosition,
        activityOrder,
        afterWrite: () =>
          recordAttemptCompletion(ctx, {
            attempt,
            positionId: args.positionId,
            game,
            definition,
            state,
          }),
      });
    },
  });
