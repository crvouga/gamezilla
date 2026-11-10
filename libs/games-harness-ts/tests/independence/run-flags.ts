import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../../../..');

/**
 * How a child `bun` run resolves workspace imports, as every package's own
 * test script does (`--tsconfig-override ../../tsconfig.json`): without the
 * override a module under a directory with its own `tsconfig.json` (a
 * package's `src/tsconfig.json`) loses the workspace aliases and its
 * imports of other packages fail.
 */
export const RESOLUTION_FLAGS = [
  '--tsconfig-override',
  join(ROOT, 'tsconfig.json'),
  '--conditions=browser',
  '--conditions=development',
] as const;
