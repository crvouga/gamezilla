import type { EndpointId } from '@pkgs/harness-root-shared-ts/network-state';
import type { MutationUploadResult } from '@pkgs/sync-engine-client-ts/mutation-upload-queue';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import { corruptJsonString } from './corruption-faults';
import type { EdgeFaultController, HarnessHttpFault } from './edge-faults';
import { corruptVerdicts } from './hostile-responses';
import { applyHostileNetworkFaults } from './http-bridge-hostile';
import type {
  HarnessHandleMutationsOpts,
  HarnessHttpRequest,
  HarnessHttpResponse,
  HarnessHttpServerHandlers,
} from './http-bridge-types';
import type { SyncNetwork } from './network';
import { classifyEndpoint } from './traffic';

type Route = 'mutations' | 'query';

/**
 * A success reply as it travels on the wire. The body is `unknown` because a
 * fault can replace it with a deliberately corrupted value.
 */
type WireReply = {
  readonly kind: Route;
  readonly correlationId: string;
  readonly ok: true;
  readonly body: unknown;
};

type PreRouteArgs = {
  readonly route: Route;
  readonly payload: HarnessHttpRequest;
  readonly serverId: EndpointId;
  readonly network: SyncNetwork;
  readonly faults?: EdgeFaultController;
  readonly clientNode: string | undefined;
};

type RouteRejection = {
  readonly message: string;
  readonly retryAfterMs?: number;
};

type MutationsResponseFaults = {
  readonly insideTxn:
    | Extract<HarnessHttpFault, { kind: 'failMutationsInsideTxnAfter' }>
    | undefined;
  readonly dropResponse: boolean;
  readonly abortBody: boolean;
  readonly failAfterCommit: boolean;
};

function httpFaultRoute(
  fault: HarnessHttpFault | undefined
): Route | undefined {
  if (fault === undefined) return undefined;
  if ('route' in fault) return fault.route;
  return undefined;
}

function clientNodeFromReplyTo(replyTo: string): string | undefined {
  return classifyEndpoint(replyTo)?.nodeId;
}

function sendError(args: {
  readonly network: SyncNetwork;
  readonly serverId: EndpointId;
  readonly replyTo: string;
  readonly correlationId: string;
  readonly message: string;
  readonly retryAfterMs?: number;
}): void {
  args.network.send(args.serverId, args.replyTo, {
    kind: 'error',
    correlationId: args.correlationId,
    ok: false,
    message: args.message,
    ...(args.retryAfterMs !== undefined
      ? { retryAfterMs: args.retryAfterMs }
      : {}),
  } satisfies HarnessHttpResponse);
}

function takeMatchingRouteFault(
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined,
  kind: HarnessHttpFault['kind'],
  route: Route
): HarnessHttpFault | undefined {
  if (clientNode === undefined || faults === undefined) return undefined;
  const fault = faults.peekHttpFault(clientNode, kind);
  if (fault === undefined) return undefined;
  if ('route' in fault && fault.route !== route) return undefined;
  return faults.takeHttpFault(clientNode, kind);
}

/** Takes an armed `serverErrorOnNext` for this route; true means the request must fail. */
function takeServerErrorOnNext(
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined,
  route: Route
): boolean {
  if (!clientNode) return false;
  const fault = faults?.peekHttpFault(clientNode, 'serverErrorOnNext');
  if (fault?.kind !== 'serverErrorOnNext' || fault.route !== route) {
    return false;
  }
  faults?.takeHttpFault(clientNode, 'serverErrorOnNext');
  return true;
}

function takeRouteRejection(args: PreRouteArgs): RouteRejection | undefined {
  const { route, faults, clientNode } = args;
  const rateLimited = takeMatchingRouteFault(
    faults,
    clientNode,
    'rateLimited',
    route
  );
  if (rateLimited?.kind === 'rateLimited') {
    return {
      message: `rate_limited:${rateLimited.retryAfterMs}`,
      retryAfterMs: rateLimited.retryAfterMs,
    };
  }
  const authExpired = takeMatchingRouteFault(
    faults,
    clientNode,
    'authExpiredInFlight',
    route
  );
  if (authExpired?.kind === 'authExpiredInFlight') {
    return { message: 'auth:expired' };
  }
  if (
    route === 'mutations' &&
    clientNode !== undefined &&
    faults?.takeHttpFault(clientNode, 'batchTooLarge')
  ) {
    return { message: 'batch_too_large' };
  }
  return undefined;
}

function applyPreRouteFaults(args: PreRouteArgs): 'continue' | 'done' {
  const { route, payload, serverId, network, faults, clientNode } = args;
  const replyTo = payload.replyTo;
  const correlationId = payload.correlationId;
  if (
    applyHostileNetworkFaults({
      route,
      replyTo,
      correlationId,
      serverId,
      network,
      faults,
      clientNode,
    }) === 'done'
  ) {
    return 'done';
  }
  const rejection = takeRouteRejection(args);
  if (rejection === undefined) return 'continue';
  sendError({ network, serverId, replyTo, correlationId, ...rejection });
  return 'done';
}

function wireQueryBody(
  body: readonly QueryResponse[],
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined
): unknown {
  if (!clientNode) return body;
  const corrupt = faults?.peekHttpFault(clientNode, 'corruptQueryResponse');
  if (corrupt?.kind !== 'corruptQueryResponse') return body;
  faults?.takeHttpFault(clientNode, 'corruptQueryResponse');
  return corruptJsonString(JSON.stringify(body), corrupt.variant);
}

async function dispatchQuery(args: {
  readonly payload: Extract<HarnessHttpRequest, { kind: 'query' }>;
  readonly serverId: EndpointId;
  readonly network: SyncNetwork;
  readonly handlers: HarnessHttpServerHandlers;
  readonly faults?: EdgeFaultController;
  readonly clientNode: string | undefined;
}): Promise<void> {
  const { payload, serverId, network, handlers, faults, clientNode } = args;
  const replyTo = payload.replyTo;
  if (
    applyPreRouteFaults({
      route: 'query',
      payload,
      serverId,
      network,
      clientNode,
      ...(faults !== undefined ? { faults } : {}),
    }) === 'done'
  ) {
    return;
  }
  if (takeServerErrorOnNext(faults, clientNode, 'query')) {
    throw new Error('harness http: injected server error on query');
  }
  if (
    clientNode !== undefined &&
    faults?.takeHttpFault(clientNode, 'dropQueryResponse')
  ) {
    await handlers.handleQuery(payload.requests, clientNode);
    return;
  }
  const abortBody =
    clientNode !== undefined &&
    httpFaultRoute(faults?.peekHttpFault(clientNode, 'abortResponseBody')) ===
      'query';
  const body = await handlers.handleQuery(payload.requests, clientNode);
  if (abortBody && clientNode !== undefined) {
    faults?.takeHttpFault(clientNode, 'abortResponseBody');
    return;
  }
  network.send(serverId, replyTo, {
    kind: 'query',
    correlationId: payload.correlationId,
    ok: true,
    body: wireQueryBody(body, faults, clientNode),
  } satisfies WireReply);
}

function applyMutationsPreHandlerFaults(args: {
  readonly payload: Extract<HarnessHttpRequest, { kind: 'mutations' }>;
  readonly serverId: EndpointId;
  readonly network: SyncNetwork;
  readonly faults?: EdgeFaultController;
  readonly clientNode: string | undefined;
}): 'continue' | 'done' {
  const { payload, serverId, network, faults, clientNode } = args;
  if (
    applyPreRouteFaults({
      route: 'mutations',
      payload,
      serverId,
      network,
      clientNode,
      ...(faults !== undefined ? { faults } : {}),
    }) === 'done'
  ) {
    return 'done';
  }
  if (takeServerErrorOnNext(faults, clientNode, 'mutations')) {
    throw new Error('harness http: injected server error on mutations');
  }
  if (
    clientNode !== undefined &&
    faults?.takeHttpFault(clientNode, 'invalidMutationsBody')
  ) {
    sendError({
      network,
      serverId,
      replyTo: payload.replyTo,
      correlationId: payload.correlationId,
      message: 'invalid_batch',
    });
    return 'done';
  }
  return 'continue';
}

function peekMutationsResponseFaults(
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined
): MutationsResponseFaults {
  if (clientNode === undefined) {
    return {
      insideTxn: undefined,
      dropResponse: false,
      abortBody: false,
      failAfterCommit: false,
    };
  }
  const insideTxn = faults?.peekHttpFault(
    clientNode,
    'failMutationsInsideTxnAfter'
  );
  return {
    insideTxn:
      insideTxn?.kind === 'failMutationsInsideTxnAfter' ? insideTxn : undefined,
    dropResponse:
      faults?.peekHttpFault(clientNode, 'dropMutationsResponse') !== undefined,
    abortBody:
      httpFaultRoute(faults?.peekHttpFault(clientNode, 'abortResponseBody')) ===
      'mutations',
    failAfterCommit:
      faults?.peekHttpFault(clientNode, 'failMutationsAfterCommit') !==
      undefined,
  };
}

function mutationsHandlerOpts(
  responseFaults: MutationsResponseFaults,
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined
): HarnessHandleMutationsOpts {
  const insideTxn = responseFaults.insideTxn;
  if (insideTxn === undefined || clientNode === undefined) return {};
  return {
    failInsideTxnAfter: insideTxn.after,
    onArmed: () => {
      faults?.takeHttpFault(clientNode, 'failMutationsInsideTxnAfter');
    },
  };
}

/** Applies the faults that act once the mutations have been handled and committed. */
function applyPostCommitFaults(
  responseFaults: MutationsResponseFaults,
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined
): 'continue' | 'done' {
  if (clientNode === undefined) return 'continue';
  if (responseFaults.dropResponse) {
    faults?.takeHttpFault(clientNode, 'dropMutationsResponse');
    return 'done';
  }
  if (responseFaults.abortBody) {
    faults?.takeHttpFault(clientNode, 'abortResponseBody');
    return 'done';
  }
  if (responseFaults.failAfterCommit) {
    faults?.takeHttpFault(clientNode, 'failMutationsAfterCommit');
    throw new Error('harness http: fail after mutations commit');
  }
  return 'continue';
}

function wireMutationsBody(
  body: MutationUploadResult,
  faults: EdgeFaultController | undefined,
  clientNode: string | undefined
): unknown {
  const corrupt = clientNode
    ? faults?.peekHttpFault(clientNode, 'corruptMutationsResponse')
    : undefined;
  if (clientNode && corrupt?.kind === 'corruptMutationsResponse') {
    faults?.takeHttpFault(clientNode, 'corruptMutationsResponse');
    return corruptJsonString(JSON.stringify(body), corrupt.variant);
  }
  const verdicts =
    clientNode === undefined
      ? undefined
      : faults?.takeHttpFault(clientNode, 'corruptVerdicts');
  if (verdicts?.kind === 'corruptVerdicts') {
    return corruptVerdicts(body, verdicts.variant);
  }
  return body;
}

async function dispatchMutations(args: {
  readonly payload: Extract<HarnessHttpRequest, { kind: 'mutations' }>;
  readonly serverId: EndpointId;
  readonly network: SyncNetwork;
  readonly handlers: HarnessHttpServerHandlers;
  readonly faults?: EdgeFaultController;
  readonly clientNode: string | undefined;
  readonly onMutationsAccepted?: (clientNodeId: string) => void | Promise<void>;
}): Promise<void> {
  const { payload, serverId, network, handlers, faults, clientNode } = args;
  if (
    applyMutationsPreHandlerFaults({
      payload,
      serverId,
      network,
      clientNode,
      ...(faults !== undefined ? { faults } : {}),
    }) === 'done'
  ) {
    return;
  }

  const responseFaults = peekMutationsResponseFaults(faults, clientNode);
  const body = await handlers.handleMutations(
    payload.mutations,
    mutationsHandlerOpts(responseFaults, faults, clientNode)
  );

  if (clientNode !== undefined) {
    await args.onMutationsAccepted?.(clientNode);
  }
  if (applyPostCommitFaults(responseFaults, faults, clientNode) === 'done') {
    return;
  }

  network.send(serverId, payload.replyTo, {
    kind: 'mutations',
    correlationId: payload.correlationId,
    ok: true,
    body: wireMutationsBody(body, faults, clientNode),
  } satisfies WireReply);
}

export async function dispatchHarnessHttpRequest(args: {
  readonly payload: HarnessHttpRequest;
  readonly serverId: EndpointId;
  readonly network: SyncNetwork;
  readonly handlers: HarnessHttpServerHandlers;
  readonly faults?: EdgeFaultController;
  readonly onMutationsAccepted?: (clientNodeId: string) => void | Promise<void>;
}): Promise<void> {
  const { payload, serverId, network, handlers, faults } = args;
  const clientNode = clientNodeFromReplyTo(payload.replyTo);
  try {
    if (payload.kind === 'query') {
      await dispatchQuery({
        payload,
        serverId,
        network,
        handlers,
        clientNode,
        ...(faults !== undefined ? { faults } : {}),
      });
      return;
    }
    await dispatchMutations({
      payload,
      serverId,
      network,
      handlers,
      clientNode,
      ...(faults !== undefined ? { faults } : {}),
      ...(args.onMutationsAccepted !== undefined
        ? { onMutationsAccepted: args.onMutationsAccepted }
        : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendError({
      network,
      serverId,
      replyTo: payload.replyTo,
      correlationId: payload.correlationId,
      message,
    });
  }
}
