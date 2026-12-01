// @io-wall-ok process environment
import { join } from 'node:path';
import { run } from '@pkgs/os-server-ts/command';

run('bunx', ['--no-install', 'vite', ...process.argv.slice(2)], {
  cwd: join(import.meta.dirname, '..'),
  env: process.env,
});
