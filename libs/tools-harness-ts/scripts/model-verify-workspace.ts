// @io-wall-ok filesystem
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { evidenceKey } from '@pkgs/conformance-shared-ts/evidence';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { copyModelEvidence } from './verify-model-evidence';

function removeModelEvidence(report: string, specUri: string): void {
  const out = specUri.replace(/\W+/g, '-');
  for (const checker of ['apalache', 'tlc'])
    removeTree(join(report, checker, out));
  const evidence = join(report, 'evidence');
  let names: readonly string[];
  try {
    names = readdirSync(evidence);
  } catch {
    return;
  }
  const prefix = `${evidenceKey(specUri)}.`;
  for (const name of names)
    if (name.startsWith(prefix)) rmSync(join(evidence, name), { force: true });
}

export async function withModelWorkspace<T>(
  packageDir: string,
  verify: (workspace: string) => Promise<T>,
  only: readonly string[],
  mergeEvidence = false
): Promise<T> {
  const cache = join(packageDir, '.cache');
  mkdirSync(cache, { recursive: true });
  const workspace = mkdtempSync(join(cache, 'model-verify-'));
  const report = join(cache, 'harness-report/models');
  try {
    return await verify(workspace);
  } finally {
    try {
      settleModelEvidence(workspace, report, only, mergeEvidence);
    } finally {
      removeTree(workspace, { whenLocked: 'leave' });
    }
  }
}

function settleModelEvidence(
  workspace: string,
  report: string,
  only: readonly string[],
  mergeEvidence: boolean
): void {
  if (!mergeEvidence) removeEvidenceFor(report, only);
  copyModelEvidence(workspace, report);
}

function removeEvidenceFor(report: string, only: readonly string[]): void {
  for (const specUri of only) removeModelEvidence(report, specUri);
}
