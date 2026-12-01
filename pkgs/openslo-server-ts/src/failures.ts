// @io-wall-ok filesystem

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { evidenceKey, sha256 } from '@pkgs/conformance-shared-ts/evidence';
import type { ObjectiveFailure } from '@pkgs/openslo-shared-ts/failure';
import { failureId, isObjectiveFailure } from '@pkgs/openslo-shared-ts/failure';

function failuresDir(reportDir: string): string {
  return join(reportDir, 'failures');
}

export function writeFailure(
  reportDir: string,
  failure: ObjectiveFailure
): void {
  const dir = failuresDir(reportDir);
  mkdirSync(dir, { recursive: true });
  const name = `${evidenceKey(failure.specUri)}.${sha256(failureId(failure)).slice(0, 16)}.json`;
  writeFileSync(join(dir, name), `${JSON.stringify(failure, null, 2)}\n`);
}

export function readFailures(reportDir: string): readonly ObjectiveFailure[] {
  const dir = failuresDir(reportDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => {
      const parsed: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      return isObjectiveFailure(parsed) ? [parsed] : [];
    });
}
