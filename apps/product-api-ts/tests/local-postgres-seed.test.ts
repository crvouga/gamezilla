import { expect, test } from 'bun:test';
import { join } from 'node:path';

import { PlatformPackSeeder } from '@apps/product-api-ts/scripts/platform-pack-seeder';
import {
  localChessPuzzleLoadFileRoot,
  localSeeders,
} from '@apps/product-api-ts/scripts/run-local-postgres-seed';
import { resolveChessPuzzlesLoadFilePath } from '@libs/chess-puzzle-server-ts/load-file';

// regression: bun-dev-chess-puzzle-load-file-root
test('the local stack seeds from the chess puzzle server load file', async () => {
  const expectedRoot = join(
    import.meta.dir,
    '../../../libs/chess-puzzle-server-ts'
  );
  const root = localChessPuzzleLoadFileRoot();

  expect(root).toBe(expectedRoot);
  expect(await Bun.file(resolveChessPuzzlesLoadFilePath(root)).exists()).toBe(
    true
  );
});

// regression: local-stack-lacks-platform-packs
test('the local stack seeds the platform puzzle packs a release publishes', () => {
  expect(
    localSeeders().some((seeder) => seeder instanceof PlatformPackSeeder)
  ).toBe(true);
});
