import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import {
  CATALOGUE_SOURCES_ROUTE,
  CATALOGUE_UPLOAD_MAX_BYTES,
  CATALOGUE_UPLOAD_MAX_CHUNKS,
  type CatalogueSourceOffer,
  catalogueSourceIdSchema,
  catalogueSourcePartKey,
  savedCatalogueSourceSchema,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { requirePermission } from '@libs/permissions-shared-ts/require-permission';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { SavedCatalogueSourceStore } from './saved-catalogue-source';

function sourceOf(
  sources: ReadonlyMap<string, PuzzleCatalogueSource>,
  c: Context
): PuzzleCatalogueSource {
  const source = sources.get(c.req.param('key') ?? '');
  if (source === undefined)
    throw new HTTPException(404, { message: 'No game loads this file.' });
  return source;
}

function partOf(c: Context): { readonly id: string; readonly part: number } {
  const id = catalogueSourceIdSchema.safeParse(c.req.param('sourceId'));
  const part = Number(c.req.param('part'));
  if (
    !id.success ||
    !Number.isInteger(part) ||
    part < 0 ||
    part >= CATALOGUE_UPLOAD_MAX_CHUNKS
  )
    throw new HTTPException(400, { message: 'Invalid puzzle source part.' });
  return { id: id.data, part };
}

/**
 * Each game's catalogue file: its bytes, uploaded in bounded parts, and the
 * saved file every environment loads from. Loading itself is a mutation.
 */
export function createCatalogueLoadApp(
  clock: Clock,
  offers: readonly CatalogueSourceOffer[]
) {
  const sources = new Map(
    offers.map((offer) => [offer.source.key, offer.source])
  );
  const saved = (source: PuzzleCatalogueSource) =>
    new SavedCatalogueSourceStore(requireRequestStore().objectStore, source);
  const app = new Hono();
  app.use(`${CATALOGUE_SOURCES_ROUTE}/*`, async (c, next) => {
    const store = requireRequestStore();
    const context = await store.sessionAuth.resolveAuthContext(
      store.sqlClient,
      c.req.raw
    );
    await requirePermission({
      db: store.sqlClient,
      auth: appAuth(context),
      permission: PERMISSION.puzzlesManage,
      nowMs: clock.now(),
    });
    await next();
  });
  app.get(`${CATALOGUE_SOURCES_ROUTE}/:key`, async (c) =>
    c.json({ source: await saved(sourceOf(sources, c)).read() })
  );
  app.post(
    `${CATALOGUE_SOURCES_ROUTE}/:key`,
    bodyLimit({ maxSize: 4096 }),
    async (c) => {
      const source = sourceOf(sources, c);
      const parsed = savedCatalogueSourceSchema.safeParse(await c.req.json());
      if (!parsed.success)
        throw new HTTPException(400, {
          message: `Invalid ${source.name} details.`,
        });
      return c.json({ source: await saved(source).save(parsed.data) });
    }
  );
  app.put(
    `${CATALOGUE_SOURCES_ROUTE}/:key/:sourceId/:part`,
    bodyLimit({ maxSize: CATALOGUE_UPLOAD_MAX_BYTES }),
    async (c) => {
      const source = sourceOf(sources, c);
      const { id, part } = partOf(c);
      const store = requireRequestStore().objectStore;
      if (part === 0 && (await saved(source).read()))
        throw new HTTPException(409, {
          message: `The ${source.name} is already saved. Load the saved file instead.`,
        });
      const key = catalogueSourcePartKey(source.key, id, part);
      if (await store.head(key))
        throw new HTTPException(409, {
          message: 'This source part was already uploaded.',
        });
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      if (bytes.byteLength === 0)
        throw new HTTPException(400, {
          message: 'The CSV source part is empty.',
        });
      await store.put(key, bytes, 'text/csv');
      return c.body(null, 201);
    }
  );
  return app;
}
