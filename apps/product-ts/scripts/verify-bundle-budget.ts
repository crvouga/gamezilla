#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  bundleBudgetViolations,
  chunkImportCycles,
  dynamicChunkPreloads,
  staticChunkImports,
} from './bundle-budget';

const dist = join(import.meta.dirname, '..', 'dist');
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const absolute = join(entry.parentPath, entry.name);
    const path = absolute.slice(dist.length + 1).replaceAll('\\', '/');
    if (!path.endsWith('.js')) {
      return { path, bytes: statSync(absolute).size };
    }
    const source = readFileSync(absolute, 'utf8');
    return {
      path,
      bytes: statSync(absolute).size,
      imports: staticChunkImports(source),
      preloads: dynamicChunkPreloads(source),
    };
  });
const violations = [
  ...bundleBudgetViolations(
    files,
    readFileSync(join(dist, 'index.html'), 'utf8')
  ),
  ...chunkImportCycles(files),
];
if (violations.length > 0) {
  process.stderr.write(`${violations.join('\n')}\n`);
  process.exit(1);
}
process.stdout.write('[bundle-budget] web dist within budget\n');
