import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import {
  pushFrameEvidence,
  syncRequestEvidence,
  syncResponseEvidence,
} from './browser-sync-evidence';

export type NetworkEvents = {
  addEventListener(type: string, listener: (event: unknown) => void): unknown;
};

export type CdpSession = {
  cdp(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

function onNetwork<T>(
  view: NetworkEvents,
  type: `Network.${string}`,
  listener: (data: T) => void
): void {
  view.addEventListener(type, (event: unknown) => {
    if (typeof event !== 'object' || event === null) return;
    const payload: T = Reflect.get(event, 'data');
    listener(payload);
  });
}

type EvidenceRecorder = (entry: unknown) => void;

function socketEvidence(view: NetworkEvents, record: EvidenceRecorder): void {
  onNetwork<{ requestId: string; url: string }>(
    view,
    'Network.webSocketCreated',
    (data) => {
      const url = new URL(data.url);
      record({
        event: 'socket',
        id: data.requestId,
        url: `${url.origin}${url.pathname}`,
      });
    }
  );
  onNetwork<{
    requestId: string;
    response: { opcode: number; payloadData: string };
  }>(view, 'Network.webSocketFrameReceived', (data) => {
    if (data.response.opcode !== 1) return;
    const push = pushFrameEvidence(data.response.payloadData);
    if (push !== undefined)
      record({ event: 'push', id: data.requestId, ...push });
  });
  onNetwork<{ requestId: string; response: { status: number } }>(
    view,
    'Network.webSocketHandshakeResponseReceived',
    (data) => {
      record({
        event: 'socket-response',
        id: data.requestId,
        status: data.response.status,
      });
    }
  );
  onNetwork<{ requestId: string; errorMessage: string }>(
    view,
    'Network.webSocketFrameError',
    (data) => {
      record({
        event: 'socket-error',
        id: data.requestId,
        error: data.errorMessage.replace(/\w+:\/\/\S+/g, '[url]'),
      });
    }
  );
  onNetwork<{ requestId: string }>(view, 'Network.webSocketClosed', (data) => {
    record({ event: 'socket-closed', id: data.requestId });
  });
}

function requestEvidence(
  view: NetworkEvents,
  record: EvidenceRecorder,
  requests: Map<string, string>
): void {
  onNetwork<{ requestId: string; request: { url: string; postData?: string } }>(
    view,
    'Network.requestWillBeSent',
    (data) => {
      const url = new URL(data.request.url);
      if (!url.pathname.startsWith('/api/')) return;
      const path = `${url.origin}${url.pathname}`;
      requests.set(data.requestId, path);
      record({
        event: 'request',
        id: data.requestId,
        url: path,
        names: syncRequestEvidence(path, data.request.postData),
      });
    }
  );
}

function responseEvidence(
  view: NetworkEvents,
  record: EvidenceRecorder,
  requests: Map<string, string>
): void {
  onNetwork<{
    requestId: string;
    response: {
      status: number;
      protocol: string;
      timing?: unknown;
      remoteIPAddress?: string;
      fromServiceWorker?: boolean;
    };
  }>(view, 'Network.responseReceived', (data) => {
    if (!requests.has(data.requestId)) return;
    record({
      event: 'response',
      id: data.requestId,
      status: data.response.status,
      protocol: data.response.protocol,
      peer: data.response.remoteIPAddress,
      serviceWorker: data.response.fromServiceWorker,
      timing: data.response.timing,
    });
  });
}

function completionEvidence(
  view: NetworkEvents,
  record: EvidenceRecorder,
  requests: Map<string, string>
): void {
  onNetwork<{
    requestId: string;
    errorText: string;
    blockedReason?: string;
    canceled?: boolean;
  }>(view, 'Network.loadingFailed', (data) => {
    if (!requests.has(data.requestId)) return;
    record({
      event: 'failed',
      id: data.requestId,
      error: data.errorText,
      blocked: data.blockedReason,
      canceled: data.canceled,
    });
    requests.delete(data.requestId);
  });
  onNetwork<{ requestId: string }>(view, 'Network.loadingFinished', (data) => {
    requests.delete(data.requestId);
  });
}

export function browserNetworkEvidence(view: NetworkEvents): string[] {
  const lines: string[] = [];
  const requests = new Map<string, string>();
  const record: EvidenceRecorder = (entry) => {
    lines.push(JSON.stringify(entry));
    if (lines.length > 200) lines.shift();
  };
  socketEvidence(view, record);
  requestEvidence(view, record, requests);
  responseEvidence(view, record, requests);
  completionEvidence(view, record, requests);
  return lines;
}

type SyncRecordLine = { event: string; id: string; url?: string };

function isSyncRecordLine(value: unknown): value is SyncRecordLine {
  return (
    typeof value === 'object' &&
    value !== null &&
    'event' in value &&
    typeof value.event === 'string' &&
    'id' in value &&
    typeof value.id === 'string' &&
    (!('url' in value) ||
      value.url === undefined ||
      typeof value.url === 'string')
  );
}

function isResponseBody(
  value: unknown
): value is { body: string; base64Encoded?: boolean } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'body' in value &&
    typeof value.body === 'string'
  );
}

function syncResponseTarget(
  line: string
): (SyncRecordLine & { url: string }) | null {
  const parsed: unknown = JSON.parse(line);
  if (!isSyncRecordLine(parsed) || parsed.url === undefined) return null;
  if (parsed.event !== 'request' || !/\/(query|mutations)$/.test(parsed.url))
    return null;
  return { ...parsed, url: parsed.url };
}

async function syncResponseSummary(
  view: CdpSession,
  target: SyncRecordLine & { url: string }
): Promise<string> {
  const response: unknown = await view.cdp('Network.getResponseBody', {
    requestId: target.id,
  });
  if (!isResponseBody(response))
    throw new TypeError('Network.getResponseBody returned no body');
  const body = response.base64Encoded
    ? Buffer.from(response.body, 'base64').toString('utf8')
    : response.body;
  return JSON.stringify({
    event: 'sync-response',
    id: target.id,
    summary: syncResponseEvidence(target.url, body),
  });
}

export async function readSyncResponseEvidence(
  view: CdpSession,
  lines: readonly string[]
): Promise<string[]> {
  const summaries: string[] = [];
  for (const line of [...lines]) {
    const target = syncResponseTarget(line);
    if (target === null) continue;
    try {
      summaries.push(await syncResponseSummary(view, target));
    } catch (error) {
      summaries.push(
        JSON.stringify({
          event: 'sync-response-unavailable',
          id: target.id,
          error: String(error),
        })
      );
    }
  }
  return summaries;
}

export async function nativeHealthEvidence(
  http: HttpClient,
  url: string,
  timers: Timers
): Promise<string> {
  const request = createDeadlineFetch({
    fetch: (input, init) => http.fetch(input, init),
    timers,
    timeoutMs: 5000,
  });
  try {
    const response = await request(url);
    return JSON.stringify({
      status: response.status,
      body: await response.text(),
    });
  } catch (error) {
    return JSON.stringify({ error: String(error) });
  }
}
