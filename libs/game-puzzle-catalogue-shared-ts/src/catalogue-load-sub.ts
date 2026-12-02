import { defineSub, type SubManifest } from '@libs/sub-shared-ts/manifest';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { catalogueSources } from './catalogue-load';
import { CATALOGUE_LOAD_MUTATIONS } from './catalogue-load-mutations';
import { catalogueLoadQuery } from './catalogue-load-query';
import { catalogueLoadTable } from './catalogue-load-table';
import { CATALOGUE_LOAD_TOPIC_MAP } from './catalogue-load-topic-map';
import { catalogueSource } from './catalogue-source-contracts';

export const PUZZLE_CATALOGUE_SUB = defineSub({
  name: 'puzzle-catalogue',
  tables: [catalogueLoadTable],
  topicMap: CATALOGUE_LOAD_TOPIC_MAP,
  queries: [catalogueLoadQuery, catalogueSource],
  mutations: async () => CATALOGUE_LOAD_MUTATIONS,
});

export function catalogueLoadSubs(games: TurnGames): readonly SubManifest[] {
  return catalogueSources(games).length === 0 ? [] : [PUZZLE_CATALOGUE_SUB];
}
