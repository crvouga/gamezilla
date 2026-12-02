// @io-wall-ok filesystem
import { rmSync } from 'node:fs';
import {
  isLocked,
  LOCK_ATTEMPTS,
  LOCK_RETRY_MS,
  sleepSync,
} from './lock-retry.ts';

export const REMOVE_ATTEMPTS = LOCK_ATTEMPTS;

export type RemoveTreePorts = {
  readonly remove: (path: string) => void;
  readonly sleep: (ms: number) => void;
  readonly warn: (message: string) => void;
};

export type RemoveTreeOptions = {
  readonly whenLocked?: 'throw' | 'leave';
  readonly ports?: RemoveTreePorts;
};

const WALL_PORTS: RemoveTreePorts = {
  remove: (path) => rmSync(path, { recursive: true, force: true }),
  sleep: sleepSync,
  warn: (message) => console.warn(message),
};

export function removeTree(
  path: string,
  options: RemoveTreeOptions = {}
): void {
  const ports = options.ports ?? WALL_PORTS;
  for (let attempt = 1; attempt <= REMOVE_ATTEMPTS; attempt++) {
    try {
      ports.remove(path);
      return;
    } catch (error) {
      if (!isLocked(error)) throw error;
      if (attempt < REMOVE_ATTEMPTS) {
        ports.sleep(LOCK_RETRY_MS);
        continue;
      }
      if (options.whenLocked !== 'leave') throw error;
      ports.warn(
        `::warning::Could not remove ${path} after ${String(REMOVE_ATTEMPTS)} attempts; the next job's checkout clean removes it: ${String(error)}`
      );
      return;
    }
  }
}
