// @io-wall-ok filesystem
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';

import type {
  NodeFs,
  NodeFsStats,
} from '@pkgs/object-store-node-fs-shared-ts/node-fs';

function readFileBytes(path: string): Promise<Uint8Array>;
function readFileBytes(path: string, encoding: 'utf8'): Promise<string>;
function readFileBytes(
  path: string,
  encoding?: 'utf8'
): Promise<Uint8Array | string> {
  return encoding === 'utf8'
    ? readFile(path, 'utf8')
    : readFile(path).then((b) => new Uint8Array(b));
}

export function wallNodeFs(): NodeFs {
  return {
    mkdir: (path, options) => mkdir(path, options),
    readFile: readFileBytes,
    writeFile: (path, contents) => writeFile(path, contents),
    rename: (from, to) => rename(from, to),
    rm: (path, options) => rm(path, options),
    readdir: (path, options) => readdir(path, options),
    stat: async (path) => {
      const s = await stat(path);
      return {
        isDirectory: () => s.isDirectory(),
        isFile: () => s.isFile(),
        size: s.size,
      } satisfies NodeFsStats;
    },
  };
}
