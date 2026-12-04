import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { MutationBatchRequest } from '@pkgs/sync-engine-shared-ts/v2';
import type { JsonCheck } from './json-shape';
import {
  isNumber,
  isString,
  listOf,
  nullable,
  optional,
  shapeOf,
} from './json-shape';

const mutationItem: JsonCheck = shapeOf({
  id: isString,
  name: isString,
  args: isString,
  clientId: isString,
  seq: isNumber,
  createdAt: isString,
  originTraceparent: nullable(isString),
  correlation: optional(shapeOf({ sessionId: isString, buildSha: isString })),
});

const mutationBatch: JsonCheck = shapeOf({ mutations: listOf(mutationItem) });

function isMutationBatch(value: unknown): value is MutationBatchRequest {
  return mutationBatch(value);
}

export const failStoppingPuzzleLoading = scenarioAction({
  name: 'failStoppingPuzzleLoading',
  act: async (s, actor: string = 'alice') => {
    const requests = s.harness.loadBalancer.requests;
    requests.rewrite(actor, 'POST', '/api/mutations', async (request) => {
      requests.rewrite(actor, 'POST', '/api/mutations', null);
      const body: unknown = await request.json();
      if (!isMutationBatch(body))
        throw new Error('The stopping mutation request is not a batch');
      return new Request(request, {
        body: JSON.stringify({
          ...body,
          mutations: body.mutations.map((mutation) => ({
            ...mutation,
            name: 'unavailableStopCommand',
          })),
        }),
      });
    });
    requests.set(actor, 'POST', '/api/mutations', null);
  },
});
