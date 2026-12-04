// @io-wall-ok random filesystem environment
import { isJsonRecord } from './json-shapes';
import type { StackIdpOrigins } from './stack-idp-accounts';

export type StackAddresses = {
  readonly apiOrigin: string;
  readonly dataDir: string;
  readonly webOrigin: string;
  readonly billingOrigin: string;
  readonly idpOrigins: StackIdpOrigins;
  readonly databaseUrl: string;
};

export function stackRunSeed(): number {
  const [value = 1] = crypto.getRandomValues(new Uint32Array(1));
  return value >>> 1;
}

export const STACK_MANIFEST_ENV = 'LOCALHOST_STACK_MANIFEST';

export function stackManifestPath(): string | null {
  const raw = process.env[STACK_MANIFEST_ENV]?.trim();
  return raw !== undefined && raw.length > 0 ? raw : null;
}

export async function readStackAddresses(): Promise<StackAddresses> {
  const path = stackManifestPath();
  if (path === null) {
    throw new Error(
      `${STACK_MANIFEST_ENV} is required for stack mode — start one with \`bun run dev\``
    );
  }
  const { readFileSync } = await import('node:fs');
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isStackAddresses(parsed))
    throw new Error(`${path} is not a stack manifest`);
  return parsed;
}

const STACK_ADDRESS_FIELDS = [
  'apiOrigin',
  'dataDir',
  'webOrigin',
  'billingOrigin',
  'databaseUrl',
] as const;

function isStackAddresses(value: unknown): value is StackAddresses {
  return (
    isJsonRecord(value) &&
    STACK_ADDRESS_FIELDS.every((field) => typeof value[field] === 'string') &&
    isJsonRecord(value['idpOrigins']) &&
    typeof value['idpOrigins']['google'] === 'string' &&
    typeof value['idpOrigins']['apple'] === 'string'
  );
}
