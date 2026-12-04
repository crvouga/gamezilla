// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { isJsonRecord } from './json-shape';

export function readPackageScripts(
  path: string
): Readonly<Record<string, string>> {
  const manifest: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const scripts = isJsonRecord(manifest) ? manifest['scripts'] : undefined;
  if (!isJsonRecord(scripts))
    throw new Error(`${path} does not declare a scripts object`);
  return Object.fromEntries(
    Object.entries(scripts).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  );
}
