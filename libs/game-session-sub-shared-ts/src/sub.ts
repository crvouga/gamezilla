import { MULTIPLAYER_MUTATIONS } from '@libs/game-matchmaking-shared-ts/multiplayer-mutations';
import { multiplayerSessionQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-session-query';
import { multiplayerSpaceQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-space-query';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { PROFILE_MATCH_QUERIES } from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import {
  MULTIPLAYER_FOREIGN_TOPICS,
  MULTIPLAYER_TOPIC_MAP,
} from '@libs/game-matchmaking-shared-ts/topic-map';
import { defineSub } from '@libs/sub-shared-ts/manifest';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  RegisteredGame,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { GAME_SESSION_PRIVACY } from './account-privacy';
import {
  GAME_SESSION_SEATS_TABLES,
  GAME_SESSION_SEATS_TOPIC_MAP,
  gameSessionSeatsQuery,
  noteGameSessionSeatsMutation,
} from './game-session-seats';
import {
  completeGameLesson,
  lessonCompletions,
  lessonCompletionTopic,
  myLessonCompletions,
} from './lesson-completions';

export function createGameSessionSub(games: readonly RegisteredGame[]) {
  return defineSub({
    name: 'game-session',
    turnGames: games,
    tables: [
      ...MULTIPLAYER_TABLES,
      ...GAME_SESSION_SEATS_TABLES,
      lessonCompletions,
    ],
    readsForeign: ['profile', 'spaces'],
    topicMap: {
      ...MULTIPLAYER_TOPIC_MAP,
      ...GAME_SESSION_SEATS_TOPIC_MAP,
      game_lesson_completions: lessonCompletionTopic,
    },
    foreignTopics: MULTIPLAYER_FOREIGN_TOPICS,
    accountPrivacy: GAME_SESSION_PRIVACY,
    queries: [
      multiplayerSessionQuery,
      multiplayerSpaceQuery,
      gameSessionSeatsQuery,
      myLessonCompletions,
      ...PROFILE_MATCH_QUERIES,
    ],
    sessionQueries: [
      'chessMultiplayerSession',
      gameSessionSeatsQuery.name,
      myLessonCompletions.name,
    ],
    mutations: async () => [
      ...MULTIPLAYER_MUTATIONS,
      noteGameSessionSeatsMutation,
      completeGameLesson,
    ],
  });
}

function withDeferredTurnGames(
  mutation: Mutation<unknown>,
  loadTurnGames: () => Promise<TurnGames>
): Mutation<unknown> {
  return {
    ...mutation,
    run: async (ctx, args) => {
      const turnGames = await loadTurnGames();
      return mutation.run({ ...ctx, env: { ...ctx.env, turnGames } }, args);
    },
  };
}

export function createDeferredGameSessionSub(
  loadTurnGames: () => Promise<TurnGames>
) {
  return defineSub({
    name: 'game-session',
    tables: [
      ...MULTIPLAYER_TABLES,
      ...GAME_SESSION_SEATS_TABLES,
      lessonCompletions,
    ],
    readsForeign: ['profile', 'spaces'],
    topicMap: {
      ...MULTIPLAYER_TOPIC_MAP,
      ...GAME_SESSION_SEATS_TOPIC_MAP,
      game_lesson_completions: lessonCompletionTopic,
    },
    foreignTopics: MULTIPLAYER_FOREIGN_TOPICS,
    accountPrivacy: GAME_SESSION_PRIVACY,
    queries: [
      multiplayerSessionQuery,
      multiplayerSpaceQuery,
      gameSessionSeatsQuery,
      myLessonCompletions,
      ...PROFILE_MATCH_QUERIES,
    ],
    sessionQueries: [
      'chessMultiplayerSession',
      gameSessionSeatsQuery.name,
      myLessonCompletions.name,
    ],
    mutations: async () => {
      const multiplayerMutations: readonly Mutation<unknown>[] =
        MULTIPLAYER_MUTATIONS;
      return [
        ...multiplayerMutations.map((mutation) =>
          withDeferredTurnGames(mutation, loadTurnGames)
        ),
        noteGameSessionSeatsMutation,
        completeGameLesson,
      ];
    },
  });
}
