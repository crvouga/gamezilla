import { useDecision } from '@libs/permissions-client-ts/use-can';
import { usePermissions } from '@libs/permissions-client-ts/use-permissions';
import { grantKeyOf } from '@libs/permissions-shared-ts/capabilities';
import {
  capabilityOf,
  identityFor,
  personOf,
} from '@libs/permissions-shared-ts/people';
import { ACTION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  insertStarted,
  startedEntries,
} from '@libs/permissions-shared-ts/puzzle-ledger';
import {
  ACCESS_REASONS,
  DAILY_PUZZLE_LIMIT_REASONS,
  tableAnswer,
} from '@libs/permissions-shared-ts/reasons';
import type { AppPolicy } from '@libs/permissions-shared-ts/world';
import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import { clientGatingLayer } from './client';

type ClientOptions = {
  readonly tables: readonly TableDef[];
  readonly policy?: AppPolicy;
};

export function accessClientLayer(options: ClientOptions): DecisionLayer {
  return clientGatingLayer({
    ...options,
    observes: ['answer', 'reason'],
    probe: (input) => {
      const decision = useDecision(grantKeyOf(capabilityOf(input)));
      return () => tableAnswer(decision(), ACCESS_REASONS);
    },
  });
}

export function dailyPuzzleLimitClientLayer(
  options: ClientOptions
): DecisionLayer {
  return clientGatingLayer({
    ...options,
    observes: ['answer', 'reason'],
    seed: (c) =>
      insertStarted(c.db, {
        ownerId: identityFor(personOf(c.input)).actorId,
        entries: startedEntries(c.input, c.nowMs),
      }),
    probe: () => {
      const permissions = usePermissions();
      return () =>
        tableAnswer(
          permissions.can(ACTION.puzzleRatedSolve),
          DAILY_PUZZLE_LIMIT_REASONS
        );
    },
  });
}
