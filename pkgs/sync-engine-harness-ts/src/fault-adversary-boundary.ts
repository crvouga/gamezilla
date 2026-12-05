import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { CORRUPTION_VARIANTS } from './catalog';
import type { FaultMove } from './fault-adversary';
import type { BoundaryFault } from './fault-profiles';
import { VERDICT_CORRUPTIONS } from './hostile-responses';

type Route = 'mutations' | 'query';

const LIVE_CUT_MAX_MS = 20_000;

function http(
  clientId: string,
  fault: Extract<FaultMove, { kind: 'http' }>['fault']
): FaultMove {
  return { kind: 'http', clientId, fault };
}

type HttpFault = Extract<FaultMove, { kind: 'http' }>['fault'];

function transportFault(
  kind: BoundaryFault,
  rng: SeededRng,
  route: Route
): HttpFault | undefined {
  switch (kind) {
    case 'serverError':
      return { kind: 'serverErrorOnNext', route };
    case 'rateLimited':
      return { kind: 'rateLimited', route, retryAfterMs: 500 + rng.int(5_000) };
    case 'unauthorized':
      return { kind: 'authExpiredInFlight', route };
    case 'forbidden':
      return { kind: 'forbidden', route };
    case 'captivePortal':
      return { kind: 'captivePortal', route };
    case 'requestLost':
      return { kind: 'dropRequest', route };
    case 'responseLost':
      return route === 'mutations'
        ? { kind: 'dropMutationsResponse' }
        : { kind: 'dropQueryResponse' };
    case 'failedAfterCommit':
      return { kind: 'failMutationsAfterCommit' };
    default:
      return undefined;
  }
}

function bodyFault(
  kind: BoundaryFault,
  rng: SeededRng,
  route: Route
): HttpFault | undefined {
  switch (kind) {
    case 'truncatedBody':
      return rng.bool(0.5)
        ? { kind: 'abortResponseBody', route }
        : route === 'mutations'
          ? { kind: 'corruptMutationsResponse', variant: 'truncatedJson' }
          : { kind: 'corruptQueryResponse', variant: 'truncatedJson' };
    case 'malformedBody': {
      const variant = rng.pick(CORRUPTION_VARIANTS);
      return route === 'mutations'
        ? { kind: 'corruptMutationsResponse', variant }
        : { kind: 'corruptQueryResponse', variant };
    }
    case 'malformedVerdicts':
      return {
        kind: 'corruptVerdicts',
        variant: rng.pick(VERDICT_CORRUPTIONS),
      };
    default:
      return undefined;
  }
}

function pushOrLiveMove(
  kind: BoundaryFault,
  rng: SeededRng,
  clientId: string
): FaultMove | undefined {
  switch (kind) {
    case 'pushDropped':
      return { kind: 'pushDropped' };
    case 'pushCorrupt':
      return {
        kind: 'pubsub',
        fault: {
          kind: 'corruptPubsubPayload',
          variant: rng.pick(CORRUPTION_VARIANTS),
        },
      };
    case 'pushDuplicated':
      return { kind: 'pubsub', fault: { kind: 'duplicatePublish', count: 1 } };
    case 'liveDisconnect':
      return { kind: 'liveCut', clientId, ms: 1 + rng.int(LIVE_CUT_MAX_MS) };
    default:
      return undefined;
  }
}

export function toBoundaryMove(
  kind: BoundaryFault,
  rng: SeededRng,
  clientId: string
): FaultMove {
  const route: Route = rng.bool(0.5) ? 'mutations' : 'query';
  const fault = transportFault(kind, rng, route) ?? bodyFault(kind, rng, route);
  if (fault !== undefined) return http(clientId, fault);
  const move = pushOrLiveMove(kind, rng, clientId);
  if (move !== undefined) return move;
  throw new Error(`unknown boundary fault ${String(kind)}`);
}
