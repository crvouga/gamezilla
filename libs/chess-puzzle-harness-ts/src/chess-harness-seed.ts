// @io-wall-ok process
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';

function canSeedFromNodeFs(): boolean {
  if (typeof process === 'undefined') return false;
  const shim: { readonly versions?: { readonly node?: unknown } } = process;
  return typeof shim.versions?.node === 'string';
}

const HARNESS_CHESS_WEB_SEED_NOW_MS = 1_700_000_000_000;

export async function seedChessPuzzlesForHarness(
  sqlClient: SqlClient
): Promise<void> {
  if (canSeedFromNodeFs()) {
    const { seedHarnessChessPuzzles } = await import(
      './seed-harness-chess-puzzles'
    );
    await seedHarnessChessPuzzles({ sqlClient });
    return;
  }
  const { seedHarnessChessPuzzlesWeb } = await import(
    './seed-harness-chess-puzzles-web'
  );
  const ids = createHarnessIds('harness-chess-puzzle-seed-web');
  await seedHarnessChessPuzzlesWeb({
    sqlClient,
    now: () => HARNESS_CHESS_WEB_SEED_NOW_MS,
    createId: ids.createId,
  });
}
