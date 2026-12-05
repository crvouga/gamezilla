// @io-wall-ok process environment
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const childArgs = process.argv.slice(2);

if (childArgs.length === 0) process.exit(0);

const result = spawnSync(
  process.execPath,
  [join(import.meta.dirname, 'configured-command.ts'), ...childArgs],
  { cwd: REPO_ROOT, env: process.env, stdio: 'inherit' }
);
if (result.error !== undefined) throw result.error;
process.exit(result.status ?? 1);
