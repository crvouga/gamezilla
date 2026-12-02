// @io-wall-ok filesystem process
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuditSnapshot } from './audit-snapshot';
import { AUDIT_SNAPSHOT } from './audit-snapshot';
import {
  integerBetween,
  isAny,
  isSafeInteger,
  isString,
  literal,
  objectOf,
  optional,
} from './checked-shape';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

const auditSnapshotShape = objectOf({
  version: literal(1),
  status: integerBetween(0, 255),
  advisories: isAny,
  error: optional(isString),
  reported: optional(isSafeInteger),
});

export function auditVerdict(json: string): AuditSnapshot {
  const parsed: unknown = JSON.parse(json);
  if (!auditSnapshotShape(parsed))
    throw new Error('Invalid current advisory evidence');
  return parsed;
}

if (import.meta.main) {
  const path =
    process.argv[2] ?? join(import.meta.dirname, '../../..', AUDIT_SNAPSHOT);
  const snapshot = auditVerdict(readFileSync(path, 'utf8'));
  if (snapshot.error) console.error(snapshot.error);
  if (snapshot.reported !== undefined)
    console.error(
      `Reported, not enforced: the registry's advisories exit ${snapshot.reported} (VERIFY_ADVISORIES=report)`
    );
  printLine(JSON.stringify(snapshot.advisories));
  process.exit(snapshot.status);
}
