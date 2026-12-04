// @io-wall-ok process
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const PRODUCT_ROOT = join(import.meta.dirname, '..');
const REPO_ROOT = join(import.meta.dirname, '../../..');
const PRINT_ENTRY = join(import.meta.dirname, 'print-app-screen-paths.ts');
const CHILD_ARGUMENTS = [
  '--tsconfig-override',
  join(REPO_ROOT, 'tsconfig.json'),
  '--conditions=browser',
  '--conditions=development',
  '--preload',
  '@pkgs/bun-test-solid-client-ts/register',
  PRINT_ENTRY,
];

function collected(stream: NodeJS.ReadableStream): () => string {
  const chunks: string[] = [];
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => chunks.push(chunk));
  return () => chunks.join('');
}

function screenPaths(output: string): readonly string[] {
  const parsed: unknown = JSON.parse(output);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((path) => typeof path === 'string')
  )
    throw new Error(`The app's screens were not a list of paths: ${output}`);
  return parsed;
}

export function liveScreenPaths(): Promise<readonly string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, CHILD_ARGUMENTS, {
      cwd: PRODUCT_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const output = collected(child.stdout);
    const failure = collected(child.stderr);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(
          new Error(`Listing the app's screens exited ${code}: ${failure()}`)
        );
        return;
      }
      resolve(screenPaths(output()));
    });
  });
}
