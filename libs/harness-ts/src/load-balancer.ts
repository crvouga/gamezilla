import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { createLogger, type Logger } from '@pkgs/logger-shared-ts/logger';
import { requestMethod, requestPath } from './http-request';
import {
  createHttpRequestControls,
  type HttpRequestControls,
} from './http-request-controls';
import type { HarnessNet } from './net';
import { harnessCrashedError } from './net';

export const HARNESS_LOAD_BALANCER_ID = 'lb';

const RECENT_ROUTE_LIMIT = 50;

export type HarnessLoadBalancerRoute = {
  readonly at: number;
  readonly from: string;
  readonly to: string | null;
  readonly method: string;
  readonly path: string;
};

export type HarnessLoadBalancerBackendStat = {
  readonly id: string;
  readonly reachable: boolean;
  readonly requests: number;
};

export type HarnessLoadBalancerSnapshot = {
  readonly id: string;
  readonly algorithm: 'round-robin';
  readonly cursor: number;
  readonly requests: number;
  readonly rejected: number;
  readonly backends: readonly HarnessLoadBalancerBackendStat[];
  readonly recentRoutes: readonly HarnessLoadBalancerRoute[];
};

export type HarnessLoadBalancerBackend = {
  readonly id: string;
  readonly fetch: ServerHttp;
};

export type HarnessLoadBalancer = {
  readonly id: string;
  readonly requests: HttpRequestControls;
  fetchFrom(fromId: string): ServerHttp;
  inspect(): HarnessLoadBalancerSnapshot;
  onRoute(listener: (route: HarnessLoadBalancerRoute) => void): () => void;
};

type LoadBalancerState = {
  cursor: number;
  requests: number;
  rejected: number;
  readonly requestsByBackend: Map<string, number>;
  readonly recentRoutes: HarnessLoadBalancerRoute[];
  readonly routeListeners: Set<(route: HarnessLoadBalancerRoute) => void>;
};

function recordRoute(
  state: LoadBalancerState,
  route: HarnessLoadBalancerRoute,
  logger: Logger
): void {
  state.recentRoutes.push(route);
  if (state.recentRoutes.length > RECENT_ROUTE_LIMIT) {
    state.recentRoutes.shift();
  }
  for (const listener of [...state.routeListeners]) {
    try {
      listener(route);
    } catch (error) {
      logger.error('route listener failed', { error: String(error) });
    }
  }
}

function createBalancerState(): LoadBalancerState {
  return {
    cursor: 0,
    requests: 0,
    rejected: 0,
    requestsByBackend: new Map(),
    recentRoutes: [],
    routeListeners: new Set(),
  };
}

type LoadBalancerArgs = {
  readonly id?: string;
  readonly net: HarnessNet;
  readonly now: () => number;
  readonly listBackends: () => readonly HarnessLoadBalancerBackend[];
};

type ForwardHttp = Parameters<ServerHttp>;

function pickBackend(
  args: LoadBalancerArgs,
  state: LoadBalancerState,
  balancerId: string,
  fromId: string
): HarnessLoadBalancerBackend | null {
  const backends = args.listBackends();
  if (backends.length === 0) return null;
  for (let step = 0; step < backends.length; step += 1) {
    const index = (state.cursor + step) % backends.length;
    const candidate = backends[index];
    if (candidate === undefined) continue;
    if (
      args.net.isReachable(balancerId, candidate.id) &&
      args.net.isReachable(fromId, candidate.id)
    ) {
      state.cursor = (index + 1) % backends.length;
      return candidate;
    }
  }
  return null;
}

function countBackendRequest(
  state: LoadBalancerState,
  backendId: string
): void {
  state.requests += 1;
  state.requestsByBackend.set(
    backendId,
    (state.requestsByBackend.get(backendId) ?? 0) + 1
  );
}

export function createHarnessLoadBalancer(
  args: LoadBalancerArgs
): HarnessLoadBalancer {
  const id = args.id ?? HARNESS_LOAD_BALANCER_ID;
  const requests = createHttpRequestControls();
  const state = createBalancerState();
  const logger = createLogger({
    name: 'harness-load-balancer',
    now: args.now,
  });

  const serve = async (
    fromId: string,
    input: ForwardHttp[0],
    init: ForwardHttp[1]
  ): Promise<Response> => {
    const wire = {
      at: args.now(),
      from: fromId,
      method: requestMethod(input, init),
      path: requestPath(input),
    };
    const backend = pickBackend(args, state, id, fromId);
    if (backend === null) {
      state.rejected += 1;
      recordRoute(state, { ...wire, to: null }, logger);
      throw noBackendError(args, { id, fromId });
    }
    countBackendRequest(state, backend.id);
    recordRoute(state, { ...wire, to: backend.id }, logger);
    const response = await args.net.wrapHop(
      fromId,
      backend.id,
      requests.wrap(fromId, backend.fetch),
      'server'
    )(input, init);
    args.net.assertReachable(fromId, id);
    args.net.assertReachable(id, backend.id);
    args.net.assertReachable(fromId, backend.id);
    return response;
  };

  return {
    id,
    requests,
    fetchFrom(fromId) {
      return args.net.wrapHop(
        fromId,
        id,
        (input, init) => serve(fromId, input, init),
        'ingress'
      );
    },
    inspect: () => inspectBalancer(state, args, id),
    onRoute(listener) {
      state.routeListeners.add(listener);
      return () => {
        state.routeListeners.delete(listener);
      };
    },
  };
}

function inspectBalancer(
  state: LoadBalancerState,
  args: LoadBalancerArgs,
  id: string
): HarnessLoadBalancerSnapshot {
  const backends = args.listBackends();
  return {
    id,
    algorithm: 'round-robin',
    cursor: backends.length === 0 ? 0 : state.cursor % backends.length,
    requests: state.requests,
    rejected: state.rejected,
    backends: backends.map((backend) => ({
      id: backend.id,
      reachable: args.net.isReachable(id, backend.id),
      requests: state.requestsByBackend.get(backend.id) ?? 0,
    })),
    recentRoutes: [...state.recentRoutes],
  };
}

function noBackendError(
  args: {
    readonly net: HarnessNet;
    readonly listBackends: () => readonly HarnessLoadBalancerBackend[];
  },
  context: { readonly id: string; readonly fromId: string }
): Error {
  const { id, fromId } = context;
  const backends = args.listBackends();
  if (backends.length === 0) return harnessCrashedError(id);
  for (const backend of backends) {
    try {
      args.net.assertReachable(id, backend.id);
      args.net.assertReachable(fromId, backend.id);
    } catch (err) {
      if (err instanceof Error) return err;
    }
  }
  return harnessCrashedError(id);
}
