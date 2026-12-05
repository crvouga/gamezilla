import { APP_QUERIES } from '@libs/runtime-shared-ts/app-queries';
import { flattenSubs } from '@libs/sub-shared-ts/flatten';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import {
  assertRunnersMatchContracts,
  type ExternalReads,
  resultRunnerRegistry,
} from '@pkgs/sync-engine-results-shared-ts/result-runner';
import {
  extractWorkload,
  type WorkloadRunners,
} from '@pkgs/sync-engine-shared-ts/extract-workload';
import { appSubServers } from './app-sub-servers';

function unavailable(): never {
  throw new Error('External service called during SQL workload extraction');
}

const rooms: RoomServicePort = {
  read: unavailable,
  setAvailability: unavailable,
  send: unavailable,
  disconnect: unavailable,
  eraseIdentity: unavailable,
};

const external: ExternalReads = {
  read: unavailable,
  invalidate: unavailable,
};

function appWorkloadRunners(): WorkloadRunners {
  const servers = flattenSubs(
    appSubServers({ rooms, billing: null }),
    'appWorkload'
  );
  const runners = resultRunnerRegistry(
    servers.flatMap((server) => server.queryRunners ?? [])
  );
  assertRunnersMatchContracts(APP_QUERIES, runners);
  return Object.fromEntries(
    Object.entries(runners).map<[string, WorkloadRunners[string]]>(
      ([name, runner]) => {
        if (runner.run !== undefined) return [name, runner];
        return [
          name,
          {
            run: (ctx, params) => runner.compose({ ...ctx, external }, params),
            allowNoStatements: name === 'puzzleCatalogueSource',
          },
        ];
      }
    )
  );
}

export function extractAppWorkload() {
  return extractWorkload(APP_QUERIES, undefined, appWorkloadRunners());
}
