import { join, resolve } from 'node:path';
import type { DmnDecision } from '@pkgs/dmn-shared-ts/model';
import { findDecision, parseDmn } from '@pkgs/dmn-shared-ts/model';

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const SPECS_DIR = join(REPO_ROOT, 'specs');

export type ManifestCapability = {
  readonly id: string;
  readonly context: string;
  readonly 'decided by': string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isManifestCapability(value: unknown): value is ManifestCapability {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['context'] === 'string' &&
    typeof value['decided by'] === 'string'
  );
}

function capabilitiesOf(manifest: unknown): readonly ManifestCapability[] {
  const product = isRecord(manifest) ? manifest['product'] : undefined;
  const capabilities = isRecord(product) ? product['capabilities'] : undefined;
  if (
    !Array.isArray(capabilities) ||
    !capabilities.every(isManifestCapability)
  ) {
    throw new Error('conformance.yaml: product.capabilities is not a list');
  }
  return capabilities;
}

export async function manifestCapabilities(): Promise<
  readonly ManifestCapability[]
> {
  const text = await Bun.file(join(SPECS_DIR, 'conformance.yaml')).text();
  return capabilitiesOf(Bun.YAML.parse(text));
}

export async function allDecisions(): Promise<readonly DmnDecision[]> {
  const paths = [...new Bun.Glob('*/*.dmn').scanSync({ cwd: SPECS_DIR })];
  const decisions: DmnDecision[] = [];
  for (const path of paths.sort()) {
    const parsed = parseDmn(await Bun.file(join(SPECS_DIR, path)).text());
    if (!parsed.ok) throw new Error(`${path}: ${parsed.issues.join('; ')}`);
    decisions.push(...parsed.definitions.decisions);
  }
  return decisions;
}

export async function decisionAt(
  path: string,
  id: string
): Promise<DmnDecision> {
  const parsed = parseDmn(await Bun.file(join(SPECS_DIR, path)).text());
  if (!parsed.ok) throw new Error(`${path}: ${parsed.issues.join('; ')}`);
  const decision = findDecision(parsed.definitions, id);
  if (decision === undefined) throw new Error(`${path} has no ${id}`);
  return decision;
}
