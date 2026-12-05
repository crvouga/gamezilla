import { expect, test } from 'bun:test';
import { readAttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import {
  BUNDLED_OWNER_ID,
  isBundledContent,
  platformEditions,
} from '@libs/game-puzzle-shared-ts/bundled-content';
import { changePuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/change-attempt-mutation';
import { discoverContent } from '@libs/game-puzzle-shared-ts/content-library';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import { startPuzzleAttemptMutation as start } from '@libs/game-puzzle-shared-ts/start-attempt-mutation';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  assertPuzzleContent,
  type BundledPuzzlePack,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import { z } from 'zod';
import { type ContentFixture, withContentFixture } from './content-fixture';
import { pileContent } from './pile-game';

const packs = (definition = 'pile:2:white'): readonly BundledPuzzlePack[] => [
  {
    id: 'starter',
    title: 'First piles',
    description: 'Take the last stones.',
    puzzles: [
      {
        id: 'starter-1',
        title: 'Two stones',
        description: '',
        difficulty: 'Gentle',
        definition,
        witness: ['take2'],
      },
      {
        id: 'starter-2',
        title: 'Three stones',
        description: '',
        difficulty: 'Gentle',
        definition: 'pile:3:white',
        witness: ['take1', 'take2'],
      },
    ],
  },
];

const rules = { rulesVersion: 1 };
const editions = platformEditions('pile', rules, packs());
const library = { ...editions, drafts: [] };
const pack = editions.revisions.find((edition) => edition.kind === 'pack');
const first = editions.revisions.find(
  (edition) => edition.title === 'Two stones'
);

async function publishPlatformEditions(f: ContentFixture): Promise<void> {
  const at = '2026-01-01T00:00:00.000Z';
  for (const r of editions.revisions)
    await f.db.run(sql`INSERT INTO puzzle_content_revisions
      (id, document_id, owner_id, game_id, kind, edition, title, description, difficulty, definition, rules_version, created_at, updated_at, deleted_at)
      VALUES (${r.id}, ${r.document_id}, ${r.owner_id}, ${r.game_id}, ${r.kind}, ${r.edition}, ${r.title}, ${r.description}, ${r.difficulty}, ${r.definition}, ${r.rules_version}, ${at}, ${at}, ${null})`);
  for (const d of editions.documents) await publishPlatformDocument(f, d.id);
}

async function publishPlatformDocument(
  f: ContentFixture,
  documentId: string
): Promise<void> {
  const d = editions.documents.find((doc) => doc.id === documentId);
  if (d === undefined) throw new Error('missing document');
  const at = '2026-01-01T00:00:00.000Z';
  await f.db.run(sql`INSERT INTO puzzle_content_documents
      (id, owner_id, game_id, kind, working_draft_id, published_revision_id, publication_count, status, created_at, updated_at, deleted_at)
      VALUES (${d.id}, ${d.owner_id}, ${d.game_id}, ${d.kind}, ${null}, ${d.published_revision_id}, ${d.publication_count}, ${d.status}, ${at}, ${at}, ${null})`);
}

const withPublished = (run: (f: ContentFixture) => Promise<void>) =>
  withContentFixture(async (fixture) => {
    await publishPlatformEditions(fixture);
    await run(fixture);
  });

test('a game publishes editions in one ordered pack, owned by no person', () => {
  expect(pack).toBeDefined();
  expect(editions.documents.every((doc) => doc.status === 'published')).toBe(
    true
  );
  expect(new Set(editions.documents.map((doc) => doc.owner_id))).toEqual(
    new Set([BUNDLED_OWNER_ID])
  );
  expect(discoverContent(library, 'pile').map((entry) => entry.title)).toEqual([
    'First piles',
    'Two stones',
    'Three stones',
  ]);
  expect(editions.documents.every((doc) => isBundledContent(doc.id))).toBe(
    true
  );
  expect(isBundledContent('a-persons-document')).toBe(false);
});

test('editions keep their identity when built again and change it when the edition or rules change', () => {
  const again = platformEditions('pile', rules, packs());
  expect(again).toEqual(editions);
  const changed = platformEditions('pile', rules, packs('pile:4:white'));
  expect(changed.revisions.map((entry) => entry.id)).not.toContain(first?.id);
  expect(changed.documents.map((doc) => doc.id)).toEqual(
    editions.documents.map((doc) => doc.id)
  );
  const replayed = platformEditions('pile', { rulesVersion: 2 }, packs());
  expect(replayed.revisions.map((entry) => entry.id)).not.toContain(first?.id);
});

test('the pack lists its puzzles by revision, in order', () => {
  const items = z
    .object({
      items: z.array(
        z.object({ puzzleId: z.string(), revisionId: z.string() })
      ),
    })
    .parse(JSON.parse(pack?.definition ?? '{}'));
  expect(items.items.map((item) => item.revisionId)).toEqual(
    editions.revisions.filter((r) => r.kind === 'puzzle').map((r) => r.id)
  );
});

test('registration refuses a seeded puzzle whose witness does not complete it', () => {
  expect(() =>
    assertPuzzleContent('pile', pileContent(), packs())
  ).not.toThrow();
  expect(() =>
    assertPuzzleContent('pile', pileContent(), packs('pile:3:white'))
  ).toThrow('needs a witness that completes it');
});

test('registration refuses an id used twice across the seeded packs', () => {
  const [one] = packs();
  if (one === undefined) throw new Error('missing pack');
  expect(() => assertPuzzleContent('pile', pileContent(), [one, one])).toThrow(
    'used twice'
  );
});

test('a published puzzle starts, completes and counts toward pack progress', async () => {
  await withPublished(async (f) => {
    if (pack === undefined || first === undefined)
      throw new Error('missing editions');
    await f.db.transaction((tx) =>
      start(f.puzzleContents).run(
        { tx, env: f.env },
        {
          attemptId: 'attempt',
          positionId: 'start',
          revisionId: first.id,
          packRevisionId: pack.id,
        }
      )
    );
    await f.db.transaction((tx) =>
      changePuzzleAttemptMutation(f.puzzleContents).run(
        { tx, env: f.env },
        {
          attemptId: 'attempt',
          parentId: 'start',
          positionId: 'done',
          command: { kind: 'play', action: 'take2' },
        }
      )
    );
    const play = await readAttemptLibrary(f.db);
    expect(play.completions.map((entry) => entry.puzzle_revision_id)).toEqual([
      first.id,
    ]);
    const progress = packProgress({
      content: library,
      play,
      packRevisionId: pack.id,
    });
    expect(progress?.completedCount).toBe(1);
    expect(progress?.next?.title).toBe('Three stones');
  });
});

test('a platform puzzle is not started inside a pack that does not hold it', async () => {
  await withPublished(async (f) => {
    if (first === undefined) throw new Error('missing editions');
    await expect(
      f.db.transaction((tx) =>
        start(f.puzzleContents).run(
          { tx, env: f.env },
          {
            attemptId: 'attempt',
            positionId: 'start',
            revisionId: first.id,
            packRevisionId: first.id,
          }
        )
      )
    ).rejects.toMatchObject({ code: 'PUZZLE_UNAVAILABLE' });
  });
});

test('a puzzle the database does not hold cannot be started, as nothing ships in code', async () => {
  await withContentFixture(async (f) => {
    if (pack === undefined || first === undefined)
      throw new Error('missing editions');
    for (const packRevisionId of [pack.id, null])
      await expect(
        f.db.transaction((tx) =>
          start(f.puzzleContents).run(
            { tx, env: f.env },
            {
              attemptId: 'unseeded',
              positionId: 'unseeded-start',
              revisionId: first.id,
              packRevisionId,
            }
          )
        )
      ).rejects.toMatchObject({ code: 'PUZZLE_UNAVAILABLE' });
  });
});

test('a cached bundled pack waits for the puzzle document before offering a start', async () => {
  await withPublished(async (f) => {
    if (pack === undefined || first === undefined)
      throw new Error('missing editions');
    const args = {
      attemptId: 'cached-attempt',
      positionId: 'cached-position',
      revisionId: first.id,
      packRevisionId: pack.id,
    };
    const startCached = () =>
      f.db.transaction((tx) =>
        start(f.puzzleContents).run({ tx, env: f.env }, args)
      );
    await f.db.run(
      sql`DELETE FROM puzzle_content_documents WHERE id = ${first.document_id}`
    );
    const play = await readAttemptLibrary(f.db);
    const cached = {
      ...library,
      documents: library.documents.filter(
        (doc) => doc.id !== first.document_id
      ),
    };
    await expect(startCached()).rejects.toMatchObject({
      code: 'PUZZLE_UNAVAILABLE',
      message: 'This puzzle is not available. Choose an available puzzle.',
    });
    expect(
      packProgress({ content: cached, play, packRevisionId: pack.id })?.items
    ).not.toContainEqual(expect.objectContaining({ revisionId: first.id }));
    await publishPlatformDocument(f, first.document_id);
    expect(
      packProgress({ content: library, play, packRevisionId: pack.id })?.next
        ?.revisionId
    ).toBe(first.id);
    await startCached();
  });
});
