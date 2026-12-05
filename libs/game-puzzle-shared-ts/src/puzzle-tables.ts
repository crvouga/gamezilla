import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { CONTENT_TABLES } from './content-tables';

export const chessPuzzles = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_puzzles',
  columns: {
    fen: 'text',
    moves: 'text',
    rating: 'integer',
    rating_deviation: 'integer',
    popularity: 'integer',
    nb_plays: 'integer',
    themes: 'json',
    game_url: 'text',
    opening_tags: 'json',
    position_key: 'text',
  },
  indexes: [
    ['rating', 'popularity', 'nb_plays'],
    ['popularity', 'nb_plays'],
  ],
  uniqueIndexes: ['position_key'],
  retiredColumns: [
    { name: 'sync_pool', type: 'boolean', note: 'not needed anymore' },
  ],
});

export const chessPuzzleProfiles = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_puzzle_profiles',
  columns: {
    owner_id: 'text',
    rating: 'integer',
    rating_deviation: 'integer',
    volatility_micros: 'integer',
    last_interaction_at: 'timestamp',
  },
});

export const chessPuzzleRatingEvents = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_puzzle_rating_events',
  columns: {
    owner_id: 'text',
    puzzle_id: 'text',
    puzzle_rating: 'integer',
    outcome: 'text',
    score_permille: 'integer',
    rating_before: 'integer',
    rating_after: 'integer',
    rating_deviation_before: 'integer',
    rating_deviation_after: 'integer',
    volatility_micros_after: 'integer',
    at: 'timestamp',
  },
  indexes: [['owner_id', 'at']],
});

export const chessPuzzleInteractions = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_puzzle_interactions',
  columns: {
    owner_id: 'text',
    puzzle_id: 'text',
    puzzle_rating: 'integer',
    kind: 'text',
    solve_idx: 'integer',
    uci: 'text',
    correct: 'boolean',
    at: 'timestamp',
    activity_order: { type: 'integer', backfill: { sql: '0' } },
  },
  retiredColumns: [
    {
      name: 'rating_before',
      type: 'integer',
      note: 'per-attempt rating lives in chess_puzzle_rating_events',
    },
    {
      name: 'rating_after',
      type: 'integer',
      note: 'per-attempt rating lives in chess_puzzle_rating_events',
    },
  ],
});

export const chessPuzzleFeedSettings = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_puzzle_feed_settings',
  columns: {
    owner_id: 'text',
    config: 'text',
  },
});

export const PUZZLE_TABLES = [
  ...CONTENT_TABLES,
  chessPuzzles,
  chessPuzzleProfiles,
  chessPuzzleFeedSettings,
  chessPuzzleRatingEvents,
  chessPuzzleInteractions,
] as const;

export const puzzleStores = {
  ratingEvents: chessPuzzleRatingEvents.name,
} as const;
