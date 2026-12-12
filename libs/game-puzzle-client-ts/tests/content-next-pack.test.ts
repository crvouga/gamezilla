import { expect, test } from 'bun:test';
import { nextPackAfter } from '@libs/game-puzzle-client-ts/content-packs';
import type { ContentCompletion } from '@libs/game-puzzle-shared-ts/attempt-types';
import { platformEditions } from '@libs/game-puzzle-shared-ts/bundled-content';
import { storedText } from '@libs/moderation-shared-ts/user-written';

const GAME = 'counting';

const shipped = (id: string) => ({
  id,
  title: id,
  description: '',
  puzzles: [
    {
      id: `${id}-1`,
      title: `${id} one`,
      description: '',
      difficulty: '',
      definition: id,
      witness: [],
    },
  ],
});

const { documents, revisions } = platformEditions(GAME, { rulesVersion: 1 }, [
  shipped('a'),
  shipped('b'),
  shipped('c'),
]);

const content = {
  documents: documents.map((doc) => ({ ...doc, published_at: doc.id })),
  drafts: [],
  revisions,
};

function editionId(title: string): string {
  const found = revisions.find(
    (revision) => storedText(revision.title) === title
  );
  if (found === undefined) throw new Error(`No edition ${title}`);
  return found.id;
}

function after(pack: string, solved: readonly string[]): string | undefined {
  const completions = solved.map(
    (title): ContentCompletion => ({
      id: title,
      owner_id: 'bob',
      puzzle_id: title,
      puzzle_revision_id: editionId(`${title} one`),
      attempt_id: title,
      position_id: title,
      statistics: '',
      deleted_at: null,
    })
  );
  return (
    storedText(
      nextPackAfter({
        content,
        play: { attempts: [], positions: [], completions },
        gameId: GAME,
        packRevisionId: editionId(pack),
      })?.title
    ) ?? undefined
  );
}

test('a finished pack leads to the next unfinished one, and never to itself', () => {
  expect(after('a', ['a'])).toBe('b');
  expect(after('a', ['a', 'b'])).toBe('c');
  expect(after('c', ['c'])).toBe('a');
  expect(after('b', ['a', 'b', 'c'])).toBeUndefined();
});
