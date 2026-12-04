// @io-wall-ok filesystem
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isObjectValue, isString } from '../scripts/checked-shape';
import type { KnownBug } from './goal-manifest';

export const KNOWN_BUGS_DIR = 'libs/tools-harness-ts/goal/known-bugs';

function textField(body: unknown, key: string): string {
  if (!isObjectValue(body)) return '';
  const value = body[key];
  return isString(value) ? value : '';
}

function knownBugOf(id: string, text: string): KnownBug {
  const body: unknown = JSON.parse(text);
  return {
    id,
    summary: textField(body, 'summary'),
    regressionTest: textField(body, 'regressionTest'),
  };
}

export function readKnownBugs(root: string): readonly KnownBug[] {
  const dir = join(root, KNOWN_BUGS_DIR);
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) =>
      knownBugOf(
        name.slice(0, -'.json'.length),
        readFileSync(join(dir, name), 'utf8')
      )
    );
}
