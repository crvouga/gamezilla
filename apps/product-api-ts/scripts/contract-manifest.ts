// @io-wall-ok filesystem
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP } from '@libs/runtime-shared-ts/app-subs';

export type ContractManifest = {
  readonly mutations: readonly string[];
  readonly queries: readonly string[];
};

const MANIFEST_PATH = resolve(import.meta.dir, '..', 'contract-manifest.json');

export async function buildContractManifest(): Promise<ContractManifest> {
  return {
    mutations: Object.keys(await APP.mutations()).sort(),
    queries: Object.keys(APP.queries).sort(),
  };
}

export function readCommittedContractManifest(): ContractManifest {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as ContractManifest;
}

export function missingNames(
  from: ContractManifest,
  to: ContractManifest
): readonly string[] {
  return (['mutations', 'queries'] as const).flatMap((field) => {
    const present = new Set(to[field]);
    return from[field]
      .filter((name) => !present.has(name))
      .map((name) => `${field}:${name}`);
  });
}

if (import.meta.main) {
  const manifest = await buildContractManifest();
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log('contract manifest written');
}
