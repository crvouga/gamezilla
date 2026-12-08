import type { GameDefinition } from '@libs/spaces-shared-ts/game';
import type { SubManifest } from '@libs/sub-shared-ts/manifest';
import { defineSub } from '@libs/sub-shared-ts/manifest';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  createPuzzleContentCatalog,
  type PuzzleContentCatalog,
} from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { appendPuzzleInteractionMutation } from './append-puzzle-interaction-mutation';
import { chessPuzzleById } from './by-id-query';
import { createContentMutations } from './content-mutations';
import { CONTENT_QUERIES } from './content-query-registry';
import { chessPuzzleFeedSettings } from './feed-settings-query';
import { chessPuzzleInteractions } from './interactions-query';
import { chessPuzzleNearest, chessPuzzlePool } from './pool-query';
import { chessPuzzleProfile } from './profile-query';
import { PUZZLE_PRIVACY } from './puzzle-account-privacy';
import { PUZZLE_TABLES } from './puzzle-tables';
import { PUZZLE_TOPIC_MAP } from './puzzle-topic-map';
import { ratePuzzleAttemptMutation } from './rate-puzzle-attempt-mutation';
import { chessPuzzleRatingEvents } from './rating-events-query';
import { savePuzzleFeedSettingsMutation } from './save-puzzle-feed-settings-mutation';

export const PUZZLE_QUERIES = [
  ...CONTENT_QUERIES,
  chessPuzzleProfile,
  chessPuzzleFeedSettings,
  chessPuzzleInteractions,
  chessPuzzleRatingEvents,
  chessPuzzlePool,
  chessPuzzleNearest,
  chessPuzzleById,
] as const;

export const PUZZLE_MUTATIONS = [
  appendPuzzleInteractionMutation,
  ratePuzzleAttemptMutation,
  savePuzzleFeedSettingsMutation,
] as const;

export const GAME_PUZZLE_SUB = defineSub({
  name: 'game-puzzle',
  accountPrivacy: PUZZLE_PRIVACY,
  tables: PUZZLE_TABLES,
  readsForeign: [],
  topicMap: PUZZLE_TOPIC_MAP,
  sessionQueries: [
    'chessPuzzleProfile',
    'chessPuzzleFeedSettings',
    'chessPuzzleInteractions',
    'chessPuzzleRatingEvents',
  ],
  queries: PUZZLE_QUERIES,
  mutations: async () => PUZZLE_MUTATIONS,
});

export type PuzzleGameOffering = Pick<
  GameDefinition,
  'id' | 'turnGame' | 'puzzleContent'
>;

export function gamePuzzleSubs(
  games: readonly PuzzleGameOffering[]
): readonly SubManifest[] {
  if (!offersPuzzles(games)) return [];
  const puzzleContents = games.flatMap((game) =>
    game.puzzleContent === undefined
      ? []
      : [{ id: game.id, puzzleContent: game.puzzleContent }]
  );
  const catalog = createPuzzleContentCatalog(puzzleContents);
  return [
    defineSub({
      ...GAME_PUZZLE_SUB,
      puzzleContents,
      mutations: async () => [
        ...PUZZLE_MUTATIONS,
        ...createContentMutations(catalog),
      ],
    }),
  ];
}

function withDeferredCatalog(
  mutation: Mutation<unknown>,
  ensureCatalog: () => Promise<void>
): Mutation<unknown> {
  return {
    ...mutation,
    run: async (ctx, args) => {
      await ensureCatalog();
      return mutation.run(ctx, args);
    },
  };
}

export function createDeferredGamePuzzleSub(args: {
  readonly catalog: PuzzleContentCatalog;
  readonly ensureCatalog: () => Promise<void>;
}): SubManifest {
  return defineSub({
    ...GAME_PUZZLE_SUB,
    mutations: async () => {
      const contentMutations: readonly Mutation<unknown>[] =
        createContentMutations(args.catalog);
      return [
        ...PUZZLE_MUTATIONS,
        ...contentMutations.map((mutation) =>
          withDeferredCatalog(mutation, args.ensureCatalog)
        ),
      ];
    },
  });
}

export function offersPuzzles(games: readonly PuzzleGameOffering[]): boolean {
  return games.some(
    (game) =>
      game.puzzleContent !== undefined ||
      game.turnGame?.capabilities.puzzles !== undefined
  );
}
