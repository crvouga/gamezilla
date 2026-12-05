// @io-wall-ok filesystem process
import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  projectTurboDryRun,
  type TurboDryRun,
} from './turbo-dry-run-projection';

export function captureTurboDryRun(
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  changedPaths?: readonly string[]
): TurboDryRun & { readonly outputBytes: number } {
  return captureDryRun('turbo', [...args, '--dry=json'], {
    cwd,
    env,
    ...(changedPaths === undefined ? {} : { changedPaths }),
  });
}

export function captureDryRun(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly temporaryRoot?: string;
    readonly changedPaths?: readonly string[];
  }
): TurboDryRun & { readonly outputBytes: number } {
  const directory = mkdtempSync(
    join(options.temporaryRoot ?? tmpdir(), 'turbo-dry-run-')
  );
  const path = join(directory, 'plan.json');
  try {
    const output = openSync(path, 'w');
    try {
      execFileSync(command, [...args], {
        cwd: options.cwd,
        env: options.env,
        stdio: ['ignore', output, 'inherit'],
      });
    } finally {
      closeSync(output);
    }
    return {
      ...projectTurboDryRun(fileChunks(path), options.changedPaths),
      outputBytes: statSync(path).size,
    };
  } finally {
    removeTree(directory, { whenLocked: 'leave' });
  }
}

const CHUNK_BYTES = 64 * 1024;

function* fileChunks(path: string): Generator<string> {
  const blocks = Math.ceil(statSync(path).size / CHUNK_BYTES);
  const input = openSync(path, 'r');
  const buffer = Buffer.alloc(CHUNK_BYTES);
  const decoder = new StringDecoder('utf8');
  try {
    for (let block = 0; block < blocks; block++) {
      const size = readSync(input, buffer, 0, CHUNK_BYTES, block * CHUNK_BYTES);
      yield decoder.write(buffer.subarray(0, size));
    }
    yield decoder.end();
  } finally {
    closeSync(input);
  }
}
