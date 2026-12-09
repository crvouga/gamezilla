import { expect, test } from 'bun:test';
import { puzzleContentAttemptsOwned } from '@libs/game-puzzle-shared-ts/attempt-query';
import { puzzleContentDocumentsById } from '@libs/game-puzzle-shared-ts/content-document-query';
import { puzzleContentOwned } from '@libs/game-puzzle-shared-ts/content-queries';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';

function createMockWaveCtx(
  respond: (q: Sql<unknown>) => readonly Record<string, unknown>[]
) {
  let waves = 0;
  let inFlight = 0;
  const ctx: QueryCtx = {
    db: {
      query: async (q: Sql<unknown>) => {
        if (inFlight === 0) waves += 1;
        inFlight += 1;
        await Promise.resolve();
        await Promise.resolve();
        inFlight -= 1;
        return [...respond(q)];
      },
    },
    env: {
      actorId: 'alice',
      accountId: 'alice',
      deviceId: 'device-1',
      isAnon: false,
      now: () => new Date('2026-12-09T00:00:00.000Z'),
    },
  };
  return { ctx, getWaves: () => waves };
}

test('puzzleContentOwned runs follow-up queries concurrently in 2 waves', async () => {
  const tracker = createMockWaveCtx((q) => {
    if (q.sql.includes('FROM puzzle_content_documents')) {
      return [
        {
          id: 'doc-1',
          working_draft_id: 'draft-1',
          published_revision_id: 'rev-1',
        },
      ];
    }
    return [];
  });
  await puzzleContentOwned.run(tracker.ctx, { gameId: 'game', afterId: '' });
  expect(tracker.getWaves()).toBe(2);
});

test('puzzleContentAttemptsOwned runs detail queries concurrently in 2 waves', async () => {
  const tracker = createMockWaveCtx((q) => {
    if (q.sql.includes('FROM puzzle_content_attempts')) {
      return [
        {
          id: 'att-1',
          current_position_id: 'pos-1',
          mode: 'ordinary',
          source_id: 'rev-1',
          pack_revision_id: 'pack-1',
        },
        {
          id: 'att-2',
          current_position_id: 'pos-2',
          mode: 'playtest',
          source_id: 'draft-1',
          pack_revision_id: null,
        },
      ];
    }
    return [];
  });
  await puzzleContentAttemptsOwned.run(tracker.ctx, {
    gameId: 'game',
    beforeOrder: Number.MAX_SAFE_INTEGER,
    beforeAt: '9999-12-31T23:59:59.999Z',
    beforeId: '',
    unfinishedOnly: false,
  });
  expect(tracker.getWaves()).toBe(2);
});

test('puzzleContentDocumentsById runs document/publication and draft/revision queries in 2 waves', async () => {
  const tracker = createMockWaveCtx((q) => {
    if (q.sql.includes('FROM puzzle_content_documents')) {
      return [
        {
          id: 'doc-1',
          working_draft_id: 'draft-1',
          published_revision_id: 'rev-1',
        },
      ];
    }
    if (q.sql.includes('FROM puzzle_content_publications')) {
      return [{ id: 'doc-1', published_revision_id: 'rev-1' }];
    }
    return [];
  });
  await puzzleContentDocumentsById.run(tracker.ctx, { ids: ['doc-1'] });
  expect(tracker.getWaves()).toBe(2);
});
