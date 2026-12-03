import { defineSub } from '@libs/sub-shared-ts/manifest';
import { SYNTHETIC_POPULATION_OPERATIONS } from './population-operations';
import { SYNTHETIC_POPULATION_QUERIES } from './population-queries';
import { SYNTHETIC_POPULATION_TABLES } from './tables';

export const SYNTHETIC_POPULATION_SUB = defineSub({
  name: 'synthetic-population',
  tables: SYNTHETIC_POPULATION_TABLES,
  topicMap: {},
  queries: SYNTHETIC_POPULATION_QUERIES,
  mutations: async () => [...SYNTHETIC_POPULATION_OPERATIONS],
});
