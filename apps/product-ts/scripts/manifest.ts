// @io-wall-ok filesystem

import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { requireRecord, requireString } from './json-shape';
import { stackRootDir } from './stack-plan-file';

export const STACK_MANIFEST_ENV = 'LOCALHOST_STACK_MANIFEST';

export type StackManifest = {
  readonly instanceId: string;
  readonly startedAtMs: number;
  readonly apiOrigin: string;
  readonly apiNodes: readonly {
    readonly id: string;
    readonly origin: string;
  }[];
  readonly webOrigin: string;
  readonly idpOrigins: {
    readonly google: string;
    readonly apple: string;
  };
  readonly billingOrigin: string;
  readonly databaseUrl: string;
  readonly s3Endpoint: string | null;
  readonly observabilityCollectorUrl: string | null;
  readonly observabilityTraceDir: string | null;
  readonly observabilityTempoUrl: string | null;
  readonly observabilityGrafanaUrl: string | null;
  readonly dataDir: string;
};

export function instanceDataDir(
  repoRoot: string,
  instance: { readonly instanceId: string; readonly keepData: boolean }
): string {
  const dir = join(stackRootDir(repoRoot), instance.instanceId);
  mkdirSync(dir, { recursive: true });
  if (!instance.keepData) {
    for (const entry of readdirSync(dir)) {
      if (entry !== 'observability') removeTree(join(dir, entry));
    }
  }
  return dir;
}

export function manifestPath(repoRoot: string, instanceId: string): string {
  return join(stackRootDir(repoRoot), `${instanceId}.json`);
}

export function writeManifest(
  repoRoot: string,
  manifest: StackManifest
): string {
  const path = manifestPath(repoRoot, manifest.instanceId);
  mkdirSync(stackRootDir(repoRoot), { recursive: true });
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return path;
}

export type ManifestEndpoints = Pick<
  StackManifest,
  'webOrigin' | 'apiOrigin' | 'billingOrigin' | 'idpOrigins'
>;

function parseIdpOrigins(value: unknown): ManifestEndpoints['idpOrigins'] {
  const origins = requireRecord(value, 'manifest idpOrigins');
  return {
    google: requireString(origins['google'], 'manifest idpOrigins google'),
    apple: requireString(origins['apple'], 'manifest idpOrigins apple'),
  };
}

function parseManifestEndpoints(value: unknown): ManifestEndpoints {
  const manifest = requireRecord(value, 'stack manifest');
  const text = (key: string) => requireString(manifest[key], `manifest ${key}`);
  return {
    webOrigin: text('webOrigin'),
    apiOrigin: text('apiOrigin'),
    billingOrigin: text('billingOrigin'),
    idpOrigins: parseIdpOrigins(manifest['idpOrigins']),
  };
}

export function readManifest(path: string): ManifestEndpoints {
  return parseManifestEndpoints(JSON.parse(readFileSync(path, 'utf8')));
}

export function removeManifest(repoRoot: string, instanceId: string): void {
  rmSync(manifestPath(repoRoot, instanceId), { force: true });
}
