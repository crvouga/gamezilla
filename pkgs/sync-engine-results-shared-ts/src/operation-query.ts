import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { SYNC_ENGINE_OPERATIONS } from '@pkgs/sync-engine-shared-ts/tables';
import {
  operationParamsSchema,
  operationWireSchema,
} from './operation-outcome';

const OPERATION_OUTCOME_QUERY = 'syncEngineOperation';

export const operationOutcomeQuery = defineQuery({
  name: OPERATION_OUTCOME_QUERY,
  params: operationParamsSchema,
  result: operationWireSchema,
  sampleParams: { mutationId: 'operation-sample' },
  retention: 'opportunistic',
  staleAfterMs: 60_000,
  sources: [SYNC_ENGINE_OPERATIONS],
  entryChannel: (_params, ctx) => [`user:${ctx.actorId}` as Topic],
});
