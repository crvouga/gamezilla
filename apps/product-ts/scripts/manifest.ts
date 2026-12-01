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

export function readManifest(path: string): StackManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as StackManifest;
}

export function removeManifest(repoRoot: string, instanceId: string): void {
  rmSync(manifestPath(repoRoot, instanceId), { force: true });
}
