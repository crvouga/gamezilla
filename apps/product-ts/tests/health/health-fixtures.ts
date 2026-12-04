import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Environment } from '../../scripts/health-hosts';

export const REPO_ROOT = resolve(import.meta.dir, '../../../..');

type StringRecord = Readonly<Record<string, string>>;

type PackageJson = {
  readonly scripts: StringRecord;
  readonly devDependencies: StringRecord;
};

function isStringRecord(value: unknown): value is StringRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((item) => typeof item === 'string')
  );
}

function isPackageJson(value: unknown): value is PackageJson {
  return (
    typeof value === 'object' &&
    value !== null &&
    'scripts' in value &&
    isStringRecord(value.scripts) &&
    'devDependencies' in value &&
    isStringRecord(value.devDependencies)
  );
}

export function readPackageJson(path: string): PackageJson {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isPackageJson(parsed))
    throw new TypeError(`${path} has no scripts or devDependencies records`);
  return parsed;
}

export const PRODUCTION: Environment = {
  production: true,
  observability: true,
  deployment: true,
};
export const STANDARD: Environment = {
  production: false,
  observability: true,
  deployment: true,
};
