#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bundleBudgetViolations, staticChunkImports } from './bundle-budget';

const dist = join(import.meta.dirname, '..', 'dist');
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const absolute = join(entry.parentPath, entry.name);
    const path = absolute.slice(dist.length + 1).replaceAll('\\', '/');
    return {
      path,
      bytes: statSync(absolute).size,
      ...(path.endsWith('.js')
        ? { imports: staticChunkImports(readFileSync(absolute, 'utf8')) }
        : {}),
    };
  });
const violations = bundleBudgetViolations(
  files,
  readFileSync(join(dist, 'index.html'), 'utf8')
);
if (violations.length > 0) {
  process.stderr.write(`${violations.join('\n')}\n`);
  process.exit(1);
}
process.stdout.write('[bundle-budget] web dist within budget\n');
