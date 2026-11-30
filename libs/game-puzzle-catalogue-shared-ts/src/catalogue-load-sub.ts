import { defineSub, type SubManifest } from '@libs/sub-shared-ts/manifest';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { catalogueSources } from './catalogue-load';
import { CATALOGUE_LOAD_MUTATIONS } from './catalogue-load-mutations';
import { catalogueLoadQuery } from './catalogue-load-query';
import { catalogueLoadTable } from './catalogue-load-table';
import { CATALOGUE_LOAD_TOPIC_MAP } from './catalogue-load-topic-map';

/**
 * Loading the puzzle catalogue from a game's file: each game's load, its
 * progress and starting and stopping it. The catalogue it writes is the
 * puzzle sub's (`GAME_PUZZLE_SUB`).
 */
export const PUZZLE_CATALOGUE_SUB = defineSub({
  name: 'puzzle-catalogue',
  tables: [catalogueLoadTable],
  topicMap: CATALOGUE_LOAD_TOPIC_MAP,
  queries: [catalogueLoadQuery],
  mutations: async () => CATALOGUE_LOAD_MUTATIONS,
});

/** The catalogue loads exactly when a registered game offers a file. */
export function catalogueLoadSubs(games: TurnGames): readonly SubManifest[] {
  return catalogueSources(games).length === 0 ? [] : [PUZZLE_CATALOGUE_SUB];
}
