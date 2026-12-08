import type {
  TopicMap,
  TopicMapEntry,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import {
  multiplayerTopics,
  multiplayerTopicsByRow,
  profileMatchPeerTopicsByRow,
} from './multiplayer-topics';

const ownedRows: TopicMapEntry = {
  topics(row, ctx, db) {
    return multiplayerTopics([String(row['owner_id'] ?? ctx.actorId)], db);
  },
  topicsByRow(rows, ctx, db) {
    return multiplayerTopicsByRow(
      rows.map((row) => [String(row['owner_id'] ?? ctx.actorId)]),
      db
    );
  },
};

export const MULTIPLAYER_TOPIC_MAP = {
  chess_multiplayer_games: {
    topics(row, _ctx, db) {
      return multiplayerTopics(
        ['white_id', 'black_id', 'red_id', 'blue_id'].map((key) =>
          String(row[key] ?? '')
        ),
        db
      );
    },
    topicsByRow(rows, _ctx, db) {
      return multiplayerTopicsByRow(
        rows.map((row) =>
          ['white_id', 'black_id', 'red_id', 'blue_id'].map((key) =>
            String(row[key] ?? '')
          )
        ),
        db
      );
    },
  },
  chess_multiplayer_players: ownedRows,
  chess_opponent_searches: ownedRows,
  chess_multiplayer_ratings: {
    topics(row, ctx) {
      return [`user:${String(row['owner_id'] ?? ctx.actorId)}`];
    },
  },
  chess_multiplayer_setups: {
    topics(row, ctx) {
      return [`user:${String(row['owner_id'] ?? ctx.actorId)}`];
    },
    rowImage: { publish: () => false },
  },
  chess_multiplayer_hands: {
    topics(row, ctx) {
      return [`user:${String(row['owner_id'] ?? ctx.actorId)}`];
    },
    rowImage: { publish: () => false },
  },
  chess_multiplayer_hidden: {
    topics() {
      return [];
    },
    rowImage: { publish: () => false },
  },
  chess_multiplayer_commands: {
    topics(row, ctx) {
      return [`user:${String(row['owner_id'] ?? ctx.actorId)}`];
    },
  },
} satisfies TopicMap;

export const MULTIPLAYER_FOREIGN_TOPICS = {
  profile: {
    async topics(row, ctx, db) {
      return (await profileMatchPeerTopicsByRow([row], ctx, db))[0] ?? [];
    },
    topicsByRow: profileMatchPeerTopicsByRow,
  },
} satisfies Readonly<
  Record<string, Pick<TopicMapEntry, 'topics' | 'topicsByRow'>>
>;
