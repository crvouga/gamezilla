import { expect, test } from 'bun:test';
import { startPuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/start-attempt-mutation';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type ContentFixture,
  createContentFixture,
  publishContentFixture,
  withContentFixture,
} from './content-fixture';

async function cachePackWithoutPuzzleDocument(fixture: ContentFixture) {
  await createContentFixture(fixture, { id: 'valley', title: 'Valley' });
  await publishContentFixture(fixture, 'valley');
  await createContentFixture(fixture, {
    id: 'rivers',
    title: 'Rivers',
    kind: 'pack',
    definition: JSON.stringify({
      items: [{ puzzleId: 'valley', revisionId: 'valley-first' }],
    }),
  });
  await publishContentFixture(fixture, 'rivers');
  await fixture.db.run(
    sql`UPDATE puzzle_content_pack_items SET deleted_at = ${'2026-11-01T03:41:00.000Z'}`
  );
  await fixture.db.run(
    sql`DELETE FROM puzzle_content_publications WHERE id = ${'valley'}`
  );
  await fixture.db.run(
    sql`DELETE FROM puzzle_content_documents WHERE id = ${'valley'}`
  );
}

test('a cached pack starts its pinned puzzle with only the puzzle revision cached (regression: cached-pack-requires-derived-membership)', async () => {
  await withContentFixture(async (fixture) => {
    await cachePackWithoutPuzzleDocument(fixture);
    const start = (
      revisionId: string,
      packRevisionId: string | null,
      attemptId: string
    ) =>
      fixture.db.transaction((tx) =>
        startPuzzleAttemptMutation(fixture.puzzleContents).run(
          { tx, env: fixture.env },
          {
            revisionId,
            packRevisionId,
            attemptId,
            positionId: `${attemptId}-start`,
          }
        )
      );
    await start('valley-first', 'rivers-first', 'offline-attempt');
    const rows = await fixture.db.query(
      sql<{
        puzzle_id: string;
        source_id: string;
        pack_revision_id: string;
      }>`SELECT puzzle_id, source_id, pack_revision_id FROM puzzle_content_attempts WHERE id = ${'offline-attempt'}`
    );
    expect(rows).toEqual([
      {
        puzzle_id: 'valley',
        source_id: 'valley-first',
        pack_revision_id: 'rivers-first',
      },
    ]);
    await expect(
      start('valley-first', null, 'standalone-attempt')
    ).rejects.toMatchObject({ code: 'PUZZLE_UNAVAILABLE' });
    await createContentFixture(fixture, { id: 'outside', title: 'Outside' });
    await publishContentFixture(fixture, 'outside');
    await expect(
      start('outside-first', 'rivers-first', 'outside-attempt')
    ).rejects.toMatchObject({ code: 'PUZZLE_UNAVAILABLE' });
  });
});
