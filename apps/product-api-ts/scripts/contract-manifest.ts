// @io-wall-ok filesystem process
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

function isNameList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function parseContractManifest(value: unknown): ContractManifest {
  if (
    typeof value === 'object' &&
    value !== null &&
    'mutations' in value &&
    'queries' in value &&
    isNameList(value.mutations) &&
    isNameList(value.queries)
  ) {
    return { mutations: value.mutations, queries: value.queries };
  }
  throw new Error(
    `${MANIFEST_PATH} must hold mutations and queries as lists of names`
  );
}

export function readCommittedContractManifest(): ContractManifest {
  return parseContractManifest(JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')));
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
  process.stdout.write('contract manifest written\n');
}
