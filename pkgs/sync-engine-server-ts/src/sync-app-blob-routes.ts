import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import {
  BLOB_CHUNK_BYTES,
  BLOB_HEADERS,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import {
  type BlobRefusalCode,
  BlobRefusedError,
} from '@pkgs/sync-engine-shared-ts/failures';
import type { AuthErrorBody } from '@pkgs/sync-engine-shared-ts/v2';
import type { Context, Hono } from 'hono';
import { isAuthErrorBody } from './auth-error';
import { blobUploadStatus, completeBlob, storeBlobChunk } from './blob-upload';
import { syncBodyCap } from './body-cap';
import type { SyncSqlVariables } from './resolve-request-sql';
import { resolveRequestSql } from './resolve-request-sql';
import type { SyncAppAuth } from './sync-app-auth';
import { assertSyncProtocol } from './sync-protocol-gate';

export type MountBlobRoutesDeps = {
  readonly resolveAuth: (
    request: Request
  ) => Promise<SyncAppAuth | AuthErrorBody>;
  readonly getSql: () => SqlClient;
  readonly getStore: () => BlobStore;
  readonly now: () => number;
  readonly createId: () => string;
};

type BlobContext = Context<{ Variables: SyncSqlVariables }>;

type Guarded =
  | { readonly ok: true; readonly actorId: string }
  | { readonly ok: false; readonly response: Response };

async function guard(
  c: BlobContext,
  deps: MountBlobRoutesDeps
): Promise<Guarded> {
  const protocolErr = assertSyncProtocol(c.req.raw);
  if (protocolErr !== null)
    return { ok: false, response: c.json(protocolErr, 401) };
  const auth = await deps.resolveAuth(c.req.raw);
  if (isAuthErrorBody(auth)) return { ok: false, response: c.json(auth, 401) };
  return { ok: true, actorId: auth.actorId };
}

function refusal(c: BlobContext, code: BlobRefusalCode): Response {
  return c.json({ error: 'blob', code }, 422);
}

async function guarded(
  c: BlobContext,
  deps: MountBlobRoutesDeps,
  handle: (actorId: string) => Promise<Response>
): Promise<Response> {
  const gate = await guard(c, deps);
  if (!gate.ok) return gate.response;
  try {
    return await handle(gate.actorId);
  } catch (error) {
    if (error instanceof BlobRefusedError) return refusal(c, error.code);
    throw error;
  }
}

export function mountBlobRoutes(
  app: Hono<{ Variables: SyncSqlVariables }>,
  deps: MountBlobRoutesDeps
): void {
  const service = (c: BlobContext) => ({
    db: resolveRequestSql(c, deps.getSql),
    store: deps.getStore(),
    now: deps.now,
    createId: deps.createId,
  });
  app.put('/blobs/:id/chunks/:index', syncBodyCap(BLOB_CHUNK_BYTES), (c) =>
    guarded(c, deps, async (actorId) => {
      const header = (name: string): string => c.req.header(name) ?? '';
      await storeBlobChunk(service(c), actorId, {
        id: c.req.param('id'),
        index: Number(c.req.param('index')),
        bytes: new Uint8Array(await c.req.arrayBuffer()),
        sha256: header(BLOB_HEADERS.chunkSha256),
        declaration: {
          size: Number(header(BLOB_HEADERS.size)),
          contentType: header(BLOB_HEADERS.contentType),
          sha256: header(BLOB_HEADERS.sha256),
        },
      });
      return c.json({ ok: true }, 200);
    })
  );
  app.get('/blobs/:id', (c) =>
    guarded(c, deps, async (actorId) =>
      c.json(
        await blobUploadStatus(service(c), actorId, c.req.param('id')),
        200
      )
    )
  );
  app.post('/blobs/:id/complete', (c) =>
    guarded(c, deps, async (actorId) => {
      await completeBlob(service(c), actorId, c.req.param('id'));
      return c.json({ ok: true }, 200);
    })
  );
}
