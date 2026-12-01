import { expect, test } from 'bun:test';
import { PLATFORM_PACK_LIMIT } from '@libs/game-puzzle-shared-ts/content-queries';
import { CONTENT_QUERIES } from '@libs/game-puzzle-shared-ts/content-query-registry';
import { CONTENT_PAGE_SIZE } from '@libs/game-puzzle-shared-ts/content-query-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { seedLargeAttemptCatalogue } from './attempt-query-fixture';
import {
  contentQueryId,
  contentQueryRunner,
  insertRows,
  seedLargeContentCatalogue,
  withContentQueryFixture,
} from './content-query-fixture';

test.each([
  ['puzzleContentPublished', { gameId: 'pile' }],
  ['puzzleContentOwned', { gameId: 'pile' }],
  ['puzzleContentDraftCopies', { documentId: 'p0000' }],
  ['puzzleContentAttemptsOwned', { gameId: 'pile' }],
  ['puzzleContentPositionsOwned', { attemptId: 'attempt-p0000' }],
] as const)(
  '%s materializes no more than its declared budget plus one overflow row',
  async (name, params) => {
    await withContentQueryFixture(async (fixture) => {
      await seedLargeContentCatalogue(fixture);
      await seedLargeAttemptCatalogue(fixture);
      const { run, reads } = contentQueryRunner(fixture);
      expect((await run(name, params)).status).toBe('ok');
      expect(reads.length).toBeGreaterThan(0);
      const budget = CONTENT_QUERIES.find(
        (query) => query.name === name
      )?.limit;
      if (budget === undefined)
        throw new Error('A page must declare its row budget');
      expect(budget).toBeLessThanOrEqual(CONTENT_PAGE_SIZE * 5);
      expect(Math.max(...reads)).toBeLessThanOrEqual(budget + 1);
    });
  }
);

// regression: platform-packs-inline-query-limit
test('puzzleContentPlatformPacks lists no more packs than a library holds, however many the platform published', async () => {
  await withContentQueryFixture(async (fixture) => {
    const stamp = '2026-01-01T00:00:00.000Z';
    const ids = Array.from({ length: PLATFORM_PACK_LIMIT + 8 }, (_, index) =>
      contentQueryId(index)
    );
    await insertRows(
      fixture,
      sql`INSERT INTO puzzle_content_publications (id, owner_id, game_id, kind, published_revision_id, publication_count, status, published_at, created_at, updated_at, deleted_at)`,
      ids.map(
        (id) =>
          sql`(${id}, ${'bundled'}, ${'pile'}, ${'pack'}, ${`${id}-edition`}, ${1}, ${'published'}, ${stamp}, ${stamp}, ${stamp}, ${null})`
      )
    );
    await insertRows(
      fixture,
      sql`INSERT INTO puzzle_content_revisions (id, document_id, owner_id, game_id, kind, edition, title, description, difficulty, definition, rules_version, created_at, updated_at, deleted_at)`,
      ids.map(
        (id) =>
          sql`(${`${id}-edition`}, ${id}, ${'bundled'}, ${'pile'}, ${'pack'}, ${1}, ${id}, ${''}, ${''}, ${'{"items":[]}'}, ${1}, ${stamp}, ${stamp}, ${null})`
      )
    );
    const { run, reads } = contentQueryRunner(fixture);
    const result = await run('puzzleContentPlatformPacks', { gameId: 'pile' });
    expect(result.status).toBe('ok');
    const budget = CONTENT_QUERIES.find(
      (query) => query.name === 'puzzleContentPlatformPacks'
    )?.limit;
    if (budget === undefined)
      throw new Error('A page must declare its row budget');
    if (result.status !== 'ok' || !('tables' in result))
      throw new Error('Platform packs did not load');
    expect(result.tables['puzzle_content_publications']).toHaveLength(
      PLATFORM_PACK_LIMIT
    );
    expect(result.tables['puzzle_content_revisions']).toHaveLength(
      PLATFORM_PACK_LIMIT
    );
    expect(Math.max(...reads)).toBeLessThanOrEqual(budget + 1);
  });
});
