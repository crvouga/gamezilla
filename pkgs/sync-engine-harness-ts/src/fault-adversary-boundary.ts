import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { CORRUPTION_VARIANTS } from './catalog';
import type { FaultMove } from './fault-adversary';
import type { BoundaryFault } from './fault-profiles';
import { VERDICT_CORRUPTIONS } from './hostile-responses';

type Route = 'mutations' | 'query';

type HttpFault = Extract<FaultMove, { kind: 'http' }>['fault'];

type BoundaryBuilder = (
  clientId: string,
  route: Route,
  rng: SeededRng
) => FaultMove;

const LIVE_CUT_MAX_MS = 20_000;

function http(clientId: string, fault: HttpFault): FaultMove {
  return { kind: 'http', clientId, fault };
}

function routedResponse(
  route: Route,
  mutations: HttpFault,
  query: HttpFault
): HttpFault {
  return route === 'mutations' ? mutations : query;
}

function corruptRouted(
  route: Route,
  variant: 'truncatedJson' | (typeof CORRUPTION_VARIANTS)[number]
): HttpFault {
  return routedResponse(
    route,
    { kind: 'corruptMutationsResponse', variant },
    { kind: 'corruptQueryResponse', variant }
  );
}

const ROUTED_HTTP_BUILDERS: Record<
  | 'serverError'
  | 'rateLimited'
  | 'unauthorized'
  | 'forbidden'
  | 'captivePortal'
  | 'requestLost'
  | 'responseLost'
  | 'failedAfterCommit'
  | 'truncatedBody'
  | 'malformedBody'
  | 'malformedVerdicts',
  BoundaryBuilder
> = {
  serverError: (clientId, route) =>
    http(clientId, { kind: 'serverErrorOnNext', route }),
  rateLimited: (clientId, route, rng) =>
    http(clientId, {
      kind: 'rateLimited',
      route,
      retryAfterMs: 500 + rng.int(5_000),
    }),
  unauthorized: (clientId, route) =>
    http(clientId, { kind: 'authExpiredInFlight', route }),
  forbidden: (clientId, route) => http(clientId, { kind: 'forbidden', route }),
  captivePortal: (clientId, route) =>
    http(clientId, { kind: 'captivePortal', route }),
  requestLost: (clientId, route) =>
    http(clientId, { kind: 'dropRequest', route }),
  responseLost: (clientId, route) =>
    http(
      clientId,
      routedResponse(
        route,
        { kind: 'dropMutationsResponse' },
        { kind: 'dropQueryResponse' }
      )
    ),
  failedAfterCommit: (clientId) =>
    http(clientId, { kind: 'failMutationsAfterCommit' }),
  truncatedBody: (clientId, route, rng) =>
    rng.bool(0.5)
      ? http(clientId, { kind: 'abortResponseBody', route })
      : http(clientId, corruptRouted(route, 'truncatedJson')),
  malformedBody: (clientId, route, rng) =>
    http(clientId, corruptRouted(route, rng.pick(CORRUPTION_VARIANTS))),
  malformedVerdicts: (clientId, _route, rng) =>
    http(clientId, {
      kind: 'corruptVerdicts',
      variant: rng.pick(VERDICT_CORRUPTIONS),
    }),
};

const PUSH_BOUNDARY_BUILDERS: Record<
  'pushDropped' | 'pushCorrupt' | 'pushDuplicated' | 'liveDisconnect',
  BoundaryBuilder
> = {
  pushDropped: () => ({ kind: 'pushDropped' }),
  pushCorrupt: (_clientId, _route, rng) => ({
    kind: 'pubsub',
    fault: {
      kind: 'corruptPubsubPayload',
      variant: rng.pick(CORRUPTION_VARIANTS),
    },
  }),
  pushDuplicated: () => ({
    kind: 'pubsub',
    fault: { kind: 'duplicatePublish', count: 1 },
  }),
  liveDisconnect: (clientId, _route, rng) => ({
    kind: 'liveCut',
    clientId,
    ms: 1 + rng.int(LIVE_CUT_MAX_MS),
  }),
};

const BOUNDARY_BUILDERS: Record<BoundaryFault, BoundaryBuilder> = {
  ...ROUTED_HTTP_BUILDERS,
  ...PUSH_BOUNDARY_BUILDERS,
};

export function toBoundaryMove(
  kind: BoundaryFault,
  rng: SeededRng,
  clientId: string
): FaultMove {
  const route: Route = rng.bool(0.5) ? 'mutations' : 'query';
  return BOUNDARY_BUILDERS[kind](clientId, route, rng);
}
