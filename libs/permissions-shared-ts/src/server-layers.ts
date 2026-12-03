import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { grantKeyOf } from './capabilities';
import { consumeQuotaMutation } from './consume-quota-mutation';
import { capabilityOf, identityFor, personOf } from './people';
import { ACTION } from './permission-catalog';
import { insertStarted, startedEntries } from './puzzle-ledger';
import { DAILY_PUZZLE_LIMIT_REASONS } from './reasons';
import type { ServerCase, ServerOperation } from './server';
import {
  allOperations,
  authorizeOperation,
  mutationsDeclaring,
  replayOperation,
  serverEnforcementLayer,
} from './server';
import type { AppPolicy } from './world';

export type AccessServerOptions = {
  readonly tables: readonly TableDef[];
  readonly routes?: Readonly<Record<string, ServerOperation>>;
  readonly ungoverned?: Readonly<Record<string, string>>;
  readonly seed?: (c: ServerCase) => Promise<void>;
  readonly policy?: AppPolicy;
  readonly guard?: MutationAuthorize;
};

export function accessServerLayer(options: AccessServerOptions): DecisionLayer {
  return serverEnforcementLayer({
    tables: options.tables,
    ...(options.policy === undefined ? {} : { policy: options.policy }),
    ...(options.guard === undefined ? {} : { guard: options.guard }),
    ...(options.seed === undefined ? {} : { seed: options.seed }),
    operationFor: (input) => {
      const capability = capabilityOf(input);
      if (options.ungoverned?.[capability] !== undefined) return null;
      const route = options.routes?.[capability];
      if (route !== undefined) return route;
      const names = mutationsDeclaring(grantKeyOf(capability));
      if (names.length === 0) {
        throw new Error(
          `conformance: "${capability}" has no route, no mutation and no reason it needs none`
        );
      }
      return allOperations(names.map(authorizeOperation));
    },
  });
}

export function dailyPuzzleLimitServerLayer(options: {
  readonly tables: readonly TableDef[];
  readonly policy?: AppPolicy;
  readonly guard?: MutationAuthorize;
}): DecisionLayer {
  const consume = replayOperation(consumeQuotaMutation, () => ({
    id: 'attempted-solve',
    quota: ACTION.puzzleRatedSolve,
    idempotencyKey: 'attempted-solve',
  }));
  return serverEnforcementLayer({
    ...options,
    reasons: DAILY_PUZZLE_LIMIT_REASONS,
    seed: (c) =>
      insertStarted(c.db, {
        ownerId: identityFor(personOf(c.input)).actorId,
        entries: startedEntries(c.input, c.nowMs),
      }),
    operationFor: () => consume,
  });
}
