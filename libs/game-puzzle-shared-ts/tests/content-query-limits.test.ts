import { expect, test } from 'bun:test';
import { CONTENT_PAGE_SIZE } from '@libs/game-puzzle-shared-ts/content-query-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  contentQueryId,
  contentQueryPublishedAt,
  contentQueryRunner,
  seedLargeContentCatalogue,
  withContentQueryFixture,
} from './content-query-fixture';

type RunResult = Awaited<
  ReturnType<ReturnType<typeof contentQueryRunner>['run']>
>;

function servedTables(result: RunResult, message: string) {
  if (result.status !== 'ok' || !('tables' in result)) throw new Error(message);
  return result.tables;
}

test('catalogue pages and selected bodies remain bounded past the global snapshot budget', async () => {
  // regression: puzzle-content-global-snapshot-overflow
  await withContentQueryFixture(async (fixture) => {
    await seedLargeContentCatalogue(fixture);
    const { run, truncations } = contentQueryRunner(fixture);
    const first = servedTables(
      await run('puzzleContentPublished', { gameId: 'pile' }),
      'The public page was not served'
    );
    expect(first['puzzle_content_publications']).toHaveLength(
      CONTENT_PAGE_SIZE
    );
    expect(first['puzzle_content_revisions']).toHaveLength(CONTENT_PAGE_SIZE);
    expect(first['puzzle_content_drafts']).toBeUndefined();
    const next = servedTables(
      await run('puzzleContentPublished', {
        gameId: 'pile',
        beforeAt: contentQueryPublishedAt(993),
        beforeId: contentQueryId(993),
      }),
      'The next page was not served'
    );
    expect(next['puzzle_content_publications']?.[0]?.['id']).toBe('p0992');
    const last = servedTables(
      await run('puzzleContentPublished', {
        gameId: 'pile',
        beforeAt: contentQueryPublishedAt(4),
        beforeId: contentQueryId(4),
      }),
      'The last page was not served'
    );
    expect(last['puzzle_content_publications']).toHaveLength(4);
    await expectOwnedAndCopies(run);
    expect(truncations).toEqual([]);
  });
});

async function expectOwnedAndCopies(
  run: ReturnType<typeof contentQueryRunner>['run']
): Promise<void> {
  const own = servedTables(
    await run('puzzleContentOwned', { gameId: 'pile', documentId: 'p0000' }),
    'The working copy was not served'
  );
  expect(own['puzzle_content_drafts']).toHaveLength(1);
  const copies = servedTables(
    await run('puzzleContentDraftCopies', { documentId: 'p0000' }),
    'The copies page was not served'
  );
  expect(copies['puzzle_content_drafts']).toHaveLength(CONTENT_PAGE_SIZE);
}

test('a page propagates withdrawal and deletion while oversized edition batches are refused', async () => {
  await withContentQueryFixture(async (fixture) => {
    await seedLargeContentCatalogue(fixture);
    await fixture.db.run(
      sql`UPDATE puzzle_content_publications SET status = ${'withdrawn'} WHERE id = ${'p1023'}`
    );
    await fixture.db.run(
      sql`UPDATE puzzle_content_publications SET deleted_at = ${'2026-10-23T01:00:00.000Z'} WHERE id = ${'p1022'}`
    );
    const { run } = contentQueryRunner(fixture);
    const page = servedTables(
      await run('puzzleContentPublished', { gameId: 'pile' }),
      'The public page was not served'
    );
    expect(
      page['puzzle_content_publications']?.find(
        (row) => row['id'] === 'p1023'
      )?.['status']
    ).toBe('withdrawn');
    expect(
      page['puzzle_content_publications']?.find(
        (row) => row['id'] === 'p1022'
      )?.['deleted_at']
    ).toBe('2026-10-23T01:00:00.000Z');
    expect(
      await run('puzzleContentEditions', {
        ids: Array.from(
          { length: 33 },
          (_, index) => `${contentQueryId(index)}-edition`
        ),
      })
    ).toEqual({ status: 'denied' });
  });
});
