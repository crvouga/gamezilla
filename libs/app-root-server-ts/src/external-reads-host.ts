import type { ExternalReads } from '@pkgs/sync-engine-results-shared-ts/result-runner';

let current: ExternalReads | null = null;

export function setExternalReads(reads: ExternalReads | null): void {
  current = reads;
}

export function getExternalReads(): ExternalReads | null {
  return current;
}
