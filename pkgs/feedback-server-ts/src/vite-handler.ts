import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import {
  BUG_REPORT_PATH,
  createBugReportHttpApp,
  MAX_REQUEST_BYTES,
} from '@pkgs/feedback-server-ts/bug-report-http-app';
import { objectStoreBugReportStore } from '@pkgs/feedback-server-ts/object-store-bug-reports';
import { createNodeFsObjectStore } from '@pkgs/object-store-node-fs-server-ts/impl-node-fs';
import { wallNodeFs } from '@pkgs/object-store-node-fs-server-ts/wall-node-fs';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

export { BUG_REPORT_PATH };

export function createDevReportDispatcher(repoRoot: string) {
  const store = createNodeFsObjectStore({
    rootDir: resolve(repoRoot, '.feedback'),
    fs: wallNodeFs(),
    layout: 'tree',
  });
  return (request: IncomingMessage, response: ServerResponse) =>
    dispatch(request, response, store);
}

/** Collects the request body, or null when it exceeds the request limit. */
async function collectBody(
  req: IncomingMessage
): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of req) {
    if (!(chunk instanceof Uint8Array))
      throw new Error('Unexpected bug report chunk');
    const bytes = new Uint8Array(chunk);
    size += bytes.byteLength;
    if (size > MAX_REQUEST_BYTES) return null;
    chunks.push(bytes);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function dispatch(
  req: IncomingMessage,
  res: ServerResponse,
  store: ObjectStore
): Promise<void> {
  const origin = `http://${req.headers.host ?? 'localhost'}`;
  const hostname = new URL(origin).hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    res.statusCode = 403;
    res.end('Local reporting only');
    return;
  }
  const body = await collectBody(req);
  if (body === null) {
    res.statusCode = 413;
    res.end('Bug report too large');
    return;
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(name, value);
  }
  const method = req.method ?? 'GET';
  const request = new Request(`${origin}${req.url}`, {
    method,
    headers,
    ...(method === 'POST' ? { body } : {}),
  });
  const response = await createBugReportHttpApp({
    store: objectStoreBugReportStore(store, wallClock),
    clock: wallClock,
    allowedOrigins: [origin],
  })(request);
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.end(new Uint8Array(await response.arrayBuffer()));
}
