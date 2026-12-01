import { expect, test } from 'bun:test';
import { contentSubscriptionPlan } from '@libs/game-puzzle-client-ts/content-subscription-plan';
import type { ContentPages } from '@libs/game-puzzle-client-ts/use-content-pages';
import type { ContentRevision } from '@libs/game-puzzle-shared-ts/content-types';

const GAME_ID = 'garden';
const PACK_ID = 'bundled:garden:plots:aaaaaaaa';

const noPages = {
  published: { cursors: () => [] },
  owned: { afterIds: () => [] },
  attempts: { cursors: () => [] },
  drafts: { afterIds: () => [] },
  positions: { afterIds: () => [] },
} as unknown as ContentPages;

function revision(id: string, kind: 'pack' | 'puzzle', definition: string) {
  return {
    id,
    document_id: id,
    owner_id: 'bundled',
    game_id: GAME_ID,
    kind,
    edition: 1,
    title: id,
    description: '',
    difficulty: '',
    definition,
    rules_version: 1,
    deleted_at: null,
  } satisfies ContentRevision;
}

const puzzleIds = Array.from(
  { length: 32 },
  (_, index) => `bundled:garden:plot-${index}:bbbbbbbb`
);
const pack = revision(
  PACK_ID,
  'pack',
  JSON.stringify({
    items: puzzleIds.map((revisionId, index) => ({
      puzzleId: `bundled:garden:plot-${index}`,
      revisionId,
    })),
  })
);

// regression: platform-pack-puzzles-not-preloaded
test('the pack list subscribes to every platform pack and its puzzles before any pack is opened', () => {
  const plan = contentSubscriptionPlan({
    gameId: GAME_ID,
    subject: { kind: 'library' },
    content: { documents: [], drafts: [], revisions: [pack] },
    play: { attempts: [], completions: [], positions: [] },
    pages: noPages,
  });
  expect(plan).toContainEqual({
    name: 'puzzleContentEditions',
    params: { ids: [PACK_ID, ...puzzleIds].sort().slice(0, 32) },
  });
  expect(plan).toContainEqual({
    name: 'puzzleContentEditions',
    params: { ids: [PACK_ID, ...puzzleIds].sort().slice(32) },
  });
  expect(plan).toContainEqual({
    name: 'puzzleContentPackItems',
    params: { revisionId: PACK_ID },
  });
});

test('the pack list asks for no pack puzzles while no platform pack has arrived', () => {
  const plan = contentSubscriptionPlan({
    gameId: GAME_ID,
    subject: { kind: 'library' },
    content: { documents: [], drafts: [], revisions: [] },
    play: { attempts: [], completions: [], positions: [] },
    pages: noPages,
  });
  expect(plan.map((request) => request.name)).not.toContain(
    'puzzleContentEditions'
  );
});
