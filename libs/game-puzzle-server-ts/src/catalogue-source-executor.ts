import { CatalogueSourceError } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-csv-scan';
import {
  type CatalogueSourceOffer,
  catalogueSourceFilePrefix,
  savedCatalogueSourceKey,
  savedCatalogueSourceSchema,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import {
  catalogueSource,
  uploadCatalogueSource,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import { decideForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { requireGrantDecision } from '@libs/permissions-shared-ts/mutation-permission';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { decideInQuery } from '@libs/permissions-shared-ts/query-permission';
import { readUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  AuthorizeCtx,
  OperationHandle,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import {
  continueOperation,
  rejectOperation,
} from '@pkgs/sync-engine-server-ts/operation-errors';
import {
  FIRST_SLICE,
  runSlice,
  SLICE_BYTES,
  type SliceCheckpoint,
  sliceCheckpointSchema,
} from './catalogue-source-slices';
import { SavedCatalogueSourceStore } from './saved-catalogue-source';

export type CatalogueObjects = () => ObjectStore;

async function requireManager(ctx: AuthorizeCtx): Promise<void> {
  const nowMs = ctx.env.now().getTime();
  const decision = await decideForActor(ctx.db, {
    identity: ctx.env,
    key: PERMISSION.puzzlesManage,
    nowMs,
    clientAtMs: nowMs,
  });
  requireGrantDecision(PERMISSION.puzzlesManage, decision);
}

export function catalogueSourceRunner(
  offers: readonly CatalogueSourceOffer[],
  objects: CatalogueObjects
) {
  const keys = new Set(offers.map((offer) => offer.source.key));
  return implementQuery(catalogueSource, {
    authorize: async (ctx) =>
      (await decideInQuery(ctx, PERMISSION.puzzlesManage)).allowed,
    async compose(_ctx, { key }) {
      if (!keys.has(key)) return null;
      const stored = await readUtf8(objects(), savedCatalogueSourceKey(key));
      return stored === null
        ? null
        : savedCatalogueSourceSchema.parse(JSON.parse(stored));
    },
  });
}

export type SliceOptions = {
  readonly sliceBytes?: number;
  readonly rowsPerPart?: number;
  readonly attemptBudgetMs?: number;
};

export const ATTEMPT_BUDGET_MS = 20_000;

const notRecorded = async (): Promise<{ readonly found: false }> => ({
  found: false,
});

type SliceLoop = {
  readonly operation: OperationHandle;
  readonly now: () => number;
  readonly budgetMs: number;
  readonly file: BlobRef;
  readonly run: (from: SliceCheckpoint) => Promise<SliceCheckpoint>;
};

async function sliceAll(loop: SliceLoop): Promise<SliceCheckpoint> {
  const startedAt = loop.now();
  let checkpoint = FIRST_SLICE;
  let longest = 0;
  for (
    let slice = 0;
    slice < loop.file.size && checkpoint.offset < loop.file.size;
    slice += 1
  ) {
    if (longest > 0 && loop.now() - startedAt + longest >= loop.budgetMs)
      throw continueOperation('More of the file remains to be processed.');
    const from = checkpoint;
    checkpoint = await loop.operation.step(`slice:${String(slice)}`, {
      result: sliceCheckpointSchema,
      reconcile: notRecorded,
      run: async () => {
        const began = loop.now();
        const done = await loop.run(from);
        longest = Math.max(longest, loop.now() - began, 1);
        return done;
      },
    });
  }
  return checkpoint;
}

async function discardUpload(
  objects: ObjectStore,
  sourceKey: string,
  uploadId: string
): Promise<void> {
  await objects.deleteMany(
    await objects.listKeys(catalogueSourceFilePrefix(sourceKey, uploadId))
  );
}

export function uploadCatalogueSourceExecutor(
  offers: readonly CatalogueSourceOffer[],
  objects: CatalogueObjects,
  options: SliceOptions = {}
) {
  const sources = new Map(
    offers.map((offer) => [offer.source.key, offer.source])
  );
  return implementMutation(uploadCatalogueSource, {
    authorize: requireManager,
    async execute({ blobs, operation, env }, { key, filename, file }) {
      const source = sources.get(key);
      if (source === undefined)
        throw rejectOperation(
          'PUZZLE_SOURCE_UNKNOWN',
          'No game loads this file.'
        );
      const store = new SavedCatalogueSourceStore(objects(), source);
      const existing = await store.read();
      if (existing !== null) return existing;
      try {
        const done = await sliceAll({
          operation,
          now: () => env.now().getTime(),
          budgetMs: options.attemptBudgetMs ?? ATTEMPT_BUDGET_MS,
          file,
          run: (from) =>
            runSlice(
              {
                source,
                fileId: operation.id,
                file,
                blobs,
                objects: objects(),
                from,
                sliceBytes: options.sliceBytes ?? SLICE_BYTES,
              },
              options.rowsPerPart
            ),
        });
        if (done.nextPart === 0)
          throw new CatalogueSourceError(
            'The CSV has a header but no puzzles.'
          );
        return await store.save({
          id: operation.id,
          filename,
          chunks: done.nextPart,
        });
      } catch (error) {
        if (!(error instanceof CatalogueSourceError)) throw error;
        await discardUpload(objects(), source.key, operation.id);
        throw rejectOperation('PUZZLE_SOURCE_INVALID', error.message);
      }
    },
  });
}
