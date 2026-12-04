import { hostingLimitApplicationLayer } from '@libs/permissions-harness-ts/application';
import { clientGatingLayer } from '@libs/permissions-harness-ts/client';
import type { ReasonWords } from '@libs/permissions-shared-ts/reasons';
import { HOSTING_LIMIT_REASONS } from '@libs/permissions-shared-ts/reasons';
import {
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import {
  SPACE_TABLES,
  seedOpenSpaces,
} from '@libs/spaces-harness-ts/space-decision-world';
import { createSpaceMutation } from '@libs/spaces-shared-ts/create-space-mutation';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';

const ANOTHER = { spaceId: 'another-space' };

const hostAnother = replayOperation(createSpaceMutation, () => ANOTHER);

function reasonWording(code: string, words: ReasonWords): string {
  const entry = Object.entries(words).find(([word]) => word === code);
  return entry?.[1] ?? `unmapped: ${code}`;
}

function refusedWith(code: string, words: ReasonWords) {
  return { answer: 'no', reason: reasonWording(code, words) };
}

function createOnDevice() {
  const client = useMutationClient();
  return async () => {
    const result = await client.mutate(createSpaceMutation, ANOTHER);
    if (result.ok) return { answer: 'yes', reason: 'none' };
    return refusedWith(result.failures[0]?.code ?? '', HOSTING_LIMIT_REASONS);
  };
}

bindDecisions({
  spec: 'hosting-limit',
  layers: {
    'application decision': hostingLimitApplicationLayer(),
    'server enforcement': serverEnforcementLayer({
      tables: SPACE_TABLES,
      reasons: HOSTING_LIMIT_REASONS,
      seed: seedOpenSpaces,
      operationFor: () => hostAnother,
    }),
    'client gating': clientGatingLayer({
      tables: SPACE_TABLES,
      observes: ['answer', 'reason'],
      seed: seedOpenSpaces,
      mutations: {
        [createSpaceMutation.name]: createSpaceMutation,
      },
      probe: createOnDevice,
    }),
  },
});
