// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { field, items, text, texts } from './formal-json';
import { TLA_DIR } from './paths';
import type { TlcRun } from './tlc';

export type TlaCheck = {
  readonly id: string;
  readonly config: string;
  readonly kind: string;
  readonly expectation: string;
  readonly properties: readonly string[];
  readonly violates: string;
  readonly violationMessage: string;
  readonly nightly: boolean;
};

export const TLA_MANIFEST: unknown = JSON.parse(
  readFileSync(join(TLA_DIR, 'manifest.json'), 'utf8')
);

function checkOf(entry: unknown): TlaCheck {
  const expectation = text(field(entry, 'expect'), 'expect');
  const violation = expectation === 'violation';
  return {
    id: text(field(entry, 'id'), 'id'),
    config: text(field(entry, 'config'), 'config'),
    kind: text(field(entry, 'kind'), 'kind'),
    expectation,
    properties: violation
      ? []
      : texts(field(entry, 'properties'), 'properties'),
    violates: violation ? text(field(entry, 'violates'), 'violates') : '',
    violationMessage: violation
      ? text(field(entry, 'violationMessage'), 'violationMessage')
      : '',
    nightly: field(entry, 'nightly') === true,
  };
}

export const TLA_CHECKS: readonly TlaCheck[] = items(
  field(TLA_MANIFEST, 'checks'),
  'checks'
).map(checkOf);

export function checkHolds(check: TlaCheck, run: TlcRun): boolean {
  if (check.expectation === 'pass') {
    return (
      run.status === 0 &&
      run.output.includes(
        'Model checking completed. No error has been found.'
      ) &&
      (run.distinctStates ?? 0) > 1000
    );
  }
  return run.status !== 0 && run.output.includes(check.violationMessage);
}
