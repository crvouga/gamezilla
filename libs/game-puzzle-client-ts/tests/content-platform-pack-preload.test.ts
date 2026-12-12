import { expect, test } from 'bun:test';
import {
  contentPreloadPlan,
  contentSubscriptionPlan,
} from '@libs/game-puzzle-client-ts/content-subscription-plan';
import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type { ContentRevision } from '@libs/game-puzzle-shared-ts/content-types';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import type { ContentPages } from '@libs/puzzle-draft-client-ts/use-content-pages';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createSignal } from 'solid-js';

const GAME_ID = 'garden';
const PACK_ID = 'bundled:garden:plots:aaaaaaaa';

const [noRows] = createSignal<readonly never[]>([]);
const [noCount] = createSignal(0);
const [noMore] = createSignal(false);
const noMoreRows = (): void => undefined;
const noIds = {
  afterIds: noRows,
  limit: noCount,
  hasMore: noMore,
  more: noMoreRows,
};
const noPages = {
  published: {
    cursors: noRows,
    documents: noRows,
    hasMore: noMore,
    more: noMoreRows,
  },
  owned: noIds,
  attempts: {
    cursors: noRows,
    limit: noCount,
    hasMore: noMore,
    more: noMoreRows,
  },
  drafts: noIds,
  positions: noIds,
} satisfies ContentPages;

function revision(id: string, kind: 'pack' | 'puzzle', definition: string) {
  return {
    id,
    document_id: id,
    owner_id: 'bundled',
    game_id: GAME_ID,
    kind,
    edition: 1,
    title: markWritten('puzzleTitle', id),
    description: markWritten('puzzleDescription', ''),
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
test('the pack list preloads every platform pack and its puzzles before any pack is opened', () => {
  const plan = contentPreloadPlan({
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

// regression: puzzle-screen-waits-on-every-platform-pack
test('an open attempt waits only on its own pack, never on the other platform packs', () => {
  const otherPack = revision(
    'bundled:garden:other:cccccccc',
    'pack',
    JSON.stringify({
      items: [
        {
          puzzleId: 'bundled:garden:other-0',
          revisionId: 'bundled:garden:other-0:dddddddd',
        },
      ],
    })
  );
  const selection = {
    gameId: GAME_ID,
    subject: { kind: 'attempt', attemptId: 'attempt-1' },
    content: { documents: [], drafts: [], revisions: [pack, otherPack] },
    play: {
      attempts: [
        {
          id: 'attempt-1',
          source_id: present(puzzleIds[0], 'puzzleIds[0]'),
          pack_revision_id: PACK_ID,
          mode: 'ordinary',
          owner_id: 'bundled',
          puzzle_id: present(puzzleIds[0], 'puzzleIds[0]'),
          game_id: GAME_ID,
          current_position_id: 'position-1',
          activity_order: 1,
          rules_version: 1,
          deleted_at: null,
          updated_at: '2026-01-01T00:00:00.000Z',
        } satisfies ContentAttempt,
      ],
      completions: [],
      positions: [],
    },
    pages: noPages,
  } satisfies Parameters<typeof contentSubscriptionPlan>[0];
  const waitedOn = JSON.stringify(contentSubscriptionPlan(selection));
  expect(waitedOn).toContain(present(puzzleIds[0], 'puzzleIds[0]'));
  expect(waitedOn).not.toContain('bundled:garden:other');
  expect(JSON.stringify(contentPreloadPlan(selection))).toContain(
    'bundled:garden:other-0:dddddddd'
  );
});

test('hydrated bundled packs skip static edition and item preloads while keeping dynamic progress live', () => {
  const hydratedRevisions = puzzleIds.map((id) => revision(id, 'puzzle', ''));
  const plan = contentPreloadPlan({
    gameId: GAME_ID,
    subject: { kind: 'library' },
    content: {
      documents: [],
      drafts: [],
      revisions: [pack, ...hydratedRevisions],
    },
    play: { attempts: [], completions: [], positions: [] },
    pages: noPages,
  });
  expect(plan.map((request) => request.name)).not.toContain(
    'puzzleContentEditions'
  );
  expect(plan.map((request) => request.name)).not.toContain(
    'puzzleContentPackItems'
  );
  expect(plan).toContainEqual({
    name: 'puzzleContentCompletionsOwned',
    params: { revisionIds: [PACK_ID, ...puzzleIds].sort().slice(0, 32) },
  });
  expect(plan).toContainEqual({
    name: 'puzzleContentAttemptsOwned',
    params: { gameId: GAME_ID, packRevisionId: PACK_ID, unfinishedOnly: true },
  });
});

// regression: platform-pack-preload-scope-churn
test('an incomplete platform pack keeps its edition batches while another pack loads and it opens', () => {
  const otherId = 'bundled:garden:other:cccccccc';
  const otherPuzzleId = 'bundled:garden:other-0:dddddddd';
  const other = revision(
    otherId,
    'pack',
    JSON.stringify({
      items: [
        { puzzleId: 'bundled:garden:other-0', revisionId: otherPuzzleId },
      ],
    })
  );
  const selection = {
    gameId: GAME_ID,
    subject: { kind: 'library' },
    content: { documents: [], drafts: [], revisions: [pack, other] },
    play: { attempts: [], completions: [], positions: [] },
    pages: noPages,
  } satisfies Parameters<typeof contentPreloadPlan>[0];

  const editions = {
    name: 'puzzleContentEditions',
    params: { ids: [otherId, otherPuzzleId].sort() },
  };
  expect(contentPreloadPlan(selection)).toContainEqual(editions);

  const opened = {
    ...selection,
    subject: { kind: 'edition', revisionId: otherId, packRevisionId: null },
    content: {
      ...selection.content,
      revisions: [
        ...selection.content.revisions,
        ...puzzleIds.map((id) => revision(id, 'puzzle', '')),
      ],
    },
  } satisfies Parameters<typeof contentPreloadPlan>[0];
  expect(contentPreloadPlan(opened)).toContainEqual(editions);
  expect(contentSubscriptionPlan(opened)).toContainEqual(editions);
});
