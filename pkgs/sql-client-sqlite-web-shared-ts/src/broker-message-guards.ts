import type { DbChangedNotify, RpcOp, RpcRequest, RpcResponse } from './rpc';

export function isRpcRequest(message: unknown): message is RpcRequest {
  if (typeof message !== 'object' || message === null) return false;
  return (
    'id' in message &&
    typeof message.id === 'string' &&
    'dbName' in message &&
    typeof message.dbName === 'string' &&
    'op' in message &&
    typeof message.op === 'string'
  );
}

export function isDbChanged(message: unknown): message is DbChangedNotify {
  if (typeof message !== 'object' || message === null) return false;
  return (
    'type' in message &&
    message.type === 'db-changed' &&
    'dbName' in message &&
    typeof message.dbName === 'string'
  );
}

export function isOpRequest<O extends RpcOp>(
  request: RpcRequest,
  op: O
): request is RpcRequest<O> {
  return request.op === op;
}

export function isRpcResponse(message: unknown): message is RpcResponse {
  return (
    typeof message === 'object' &&
    message !== null &&
    'ok' in message &&
    'id' in message &&
    typeof message.id === 'string'
  );
}

export function isForceReleaseAllMessage(
  message: unknown
): message is { readonly type: 'force-release-all'; readonly id?: string } {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === 'force-release-all'
  );
}
