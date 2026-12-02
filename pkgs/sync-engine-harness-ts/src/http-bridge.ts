import type { EndpointId } from '@pkgs/harness-root-shared-ts/network-state';
import type { Scheduler as VirtualScheduler } from '@pkgs/harness-root-shared-ts/scheduler';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import type {
  MutationUploadResult,
  MutationUploadRow,
} from '@pkgs/sync-engine-client-ts/mutation-upload-queue';
import { validateWireQueryBatch } from '@pkgs/sync-engine-client-ts/query-wire-validation';
import type { QueryRequest } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import { SyncApiAuthError } from '@pkgs/sync-engine-client-ts/sync-http-client';
import { SyncHttpRateLimitError } from '@pkgs/sync-engine-client-ts/sync-http-rate-limit-error';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import type { EdgeFaultController } from './edge-faults';
import { dispatchHarnessHttpRequest } from './http-bridge-dispatch';
import type { HarnessHttpPending } from './http-bridge-rpc';
import { abortAllPending, createHarnessHttpRpc } from './http-bridge-rpc';
import type {
  HarnessHttpRequest,
  HarnessHttpResponse,
  HarnessHttpServerHandlers,
} from './http-bridge-types';
import type { SyncNetwork } from './network';
import { classifyEndpoint } from './traffic';
import { isWireRecord } from './wire-record';

function isHttpRequest(value: unknown): value is HarnessHttpRequest {
  return (
    isWireRecord(value) &&
    typeof value['kind'] === 'string' &&
    typeof value['correlationId'] === 'string' &&
    typeof value['replyTo'] === 'string'
  );
}

function isHttpResponse(value: unknown): value is HarnessHttpResponse {
  return (
    isWireRecord(value) &&
    typeof value['correlationId'] === 'string' &&
    'ok' in value
  );
}

export function bindHarnessHttpServer(args: {
  readonly network: SyncNetwork;
  readonly serverId: EndpointId;
  readonly handlers: HarnessHttpServerHandlers;
  readonly faults?: EdgeFaultController;
  readonly onMutationsAccepted?: (clientNodeId: string) => void | Promise<void>;
}): () => void {
  args.network.register(args.serverId, async (payload) => {
    if (!isHttpRequest(payload)) return;
    await dispatchHarnessHttpRequest({
      payload,
      serverId: args.serverId,
      network: args.network,
      handlers: args.handlers,
      ...(args.faults !== undefined ? { faults: args.faults } : {}),
      ...(args.onMutationsAccepted !== undefined
        ? { onMutationsAccepted: args.onMutationsAccepted }
        : {}),
    });
  });

  return () => args.network.unregister(args.serverId);
}

export function bindHarnessHttpLoadBalancer(args: {
  readonly network: SyncNetwork;
  readonly balancerId: EndpointId;
  readonly nodes: readonly {
    readonly id: EndpointId;
    readonly handlers: HarnessHttpServerHandlers;
  }[];
  readonly faults?: EdgeFaultController;
  readonly onMutationsAccepted?: (clientNodeId: string) => void | Promise<void>;
}): () => void {
  if (args.nodes.length === 0) throw new Error('harness http: no server nodes');
  let nextNode = 0;
  args.network.register(args.balancerId, async (payload) => {
    if (!isHttpRequest(payload)) return;
    const node = args.nodes[nextNode % args.nodes.length];
    if (node === undefined) throw new Error('harness http: no server nodes');
    nextNode += 1;
    await dispatchHarnessHttpRequest({
      payload,
      serverId: node.id,
      network: args.network,
      handlers: node.handlers,
      ...(args.faults !== undefined ? { faults: args.faults } : {}),
      ...(args.onMutationsAccepted !== undefined
        ? { onMutationsAccepted: args.onMutationsAccepted }
        : {}),
    });
  });
  return () => args.network.unregister(args.balancerId);
}

export type HarnessHttpClient = {
  readonly postQueries: (
    requests: readonly QueryRequest[]
  ) => Promise<readonly QueryResponse[]>;
  readonly postMutations: (
    mutations: readonly MutationUploadRow[]
  ) => Promise<MutationUploadResult>;
  readonly abortPending: () => void;
  readonly dispose: () => void;
};

const DEFAULT_RPC_TIMEOUT_MS = 5_000;

function unwrapOk(
  res: HarnessHttpResponse
): Extract<HarnessHttpResponse, { readonly ok: true }> {
  if (!res.ok) {
    if (res.message.startsWith('rate_limited:')) {
      const ms =
        res.retryAfterMs ?? Number(res.message.slice('rate_limited:'.length));
      throw new SyncHttpRateLimitError(ms);
    }
    if (res.message === 'auth:expired') {
      throw new SyncApiAuthError('expired');
    }
    throw new Error(res.message);
  }
  return res;
}

function bindClientReceiver(args: {
  readonly network: SyncNetwork;
  readonly clientId: EndpointId;
  readonly pending: HarnessHttpPending;
  readonly nodeId: string | undefined;
  readonly onSyncResponseDelivered?: () => void | Promise<void>;
}): void {
  args.network.register(args.clientId, (payload) => {
    if (!isHttpResponse(payload)) return;
    const waiter = args.pending.get(payload.correlationId);
    if (waiter === undefined) return;
    args.pending.delete(payload.correlationId);
    waiter.resolve(payload);
    if (
      args.onSyncResponseDelivered !== undefined &&
      args.nodeId !== undefined
    ) {
      void Promise.resolve(args.onSyncResponseDelivered());
    }
  });
}

type HarnessHttpClientArgs = {
  readonly network: SyncNetwork;
  readonly clientId: EndpointId;
  readonly serverId: EndpointId;
  readonly createId: () => string;
  readonly scheduler: VirtualScheduler;
  readonly rpcTimeoutMs?: number;
  readonly onSyncResponseDelivered?: () => void | Promise<void>;
};

function connectHarnessHttpRpc(
  args: HarnessHttpClientArgs,
  pending: HarnessHttpPending
): ReturnType<typeof createHarnessHttpRpc> {
  bindClientReceiver({
    network: args.network,
    clientId: args.clientId,
    pending,
    nodeId: classifyEndpoint(args.clientId)?.nodeId,
    ...(args.onSyncResponseDelivered !== undefined
      ? { onSyncResponseDelivered: args.onSyncResponseDelivered }
      : {}),
  });
  return createHarnessHttpRpc({
    network: args.network,
    clientId: args.clientId,
    serverId: args.serverId,
    scheduler: args.scheduler,
    timeoutMs: args.rpcTimeoutMs ?? DEFAULT_RPC_TIMEOUT_MS,
    pending,
  });
}

export function createHarnessHttpClient(
  args: HarnessHttpClientArgs
): HarnessHttpClient {
  const pending: HarnessHttpPending = new Map();
  let disposed = false;
  const rpc = connectHarnessHttpRpc(args, pending);

  return {
    async postQueries(requests) {
      if (disposed) throw new HttpNetworkError('harness http client disposed');
      const res = unwrapOk(
        await rpc({
          kind: 'query',
          correlationId: args.createId(),
          requests,
        })
      );
      if (res.kind !== 'query') {
        throw new Error('harness http: unexpected response');
      }
      return validateWireQueryBatch(res.body, requests.length);
    },
    async postMutations(mutations) {
      if (disposed) throw new HttpNetworkError('harness http client disposed');
      const res = unwrapOk(
        await rpc({
          kind: 'mutations',
          correlationId: args.createId(),
          mutations,
        })
      );
      if (res.kind !== 'mutations') {
        throw new Error('harness http: unexpected response');
      }
      return res.body;
    },
    abortPending: () => {
      abortAllPending(pending, 'harness http client disconnected');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      abortAllPending(pending, 'harness http client disposed');
      args.network.unregister(args.clientId);
    },
  };
}
