// @io-wall-ok filesystem
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lastSegment } from '@pkgs/os-shared-ts/slash-path';

function subdirs(dir: string): readonly string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(dir, entry.name));
}

type EvidenceScan = { readonly dir: string; readonly depth: number };

const MAX_EVIDENCE_SCANS = 100_000;

function withEvidence(root: string, depth: number): readonly string[] {
  const found: string[] = [];
  const pending: EvidenceScan[] = [{ dir: root, depth }];
  for (let step = 0; step < MAX_EVIDENCE_SCANS && pending.length > 0; step++) {
    const scan = pending.pop();
    if (scan === undefined) break;
    if (!existsSync(scan.dir)) continue;
    if (existsSync(join(scan.dir, 'evidence'))) found.push(scan.dir);
    if (scan.depth === 0) continue;
    const children = subdirs(scan.dir)
      .filter((sub) => lastSegment(sub) !== 'evidence')
      .map((sub): EvidenceScan => ({ dir: sub, depth: scan.depth - 1 }))
      .reverse();
    pending.push(...children);
  }
  if (pending.length > 0)
    throw new RangeError(
      `withEvidence visited more than ${MAX_EVIDENCE_SCANS} directories`
    );
  return found;
}

export function reportBuckets(repoRoot: string): readonly string[] {
  return [
    ...['apps', 'libs', 'pkgs'].flatMap((tier) =>
      subdirs(join(repoRoot, tier)).flatMap((pkg) => [
        ...subdirs(join(pkg, '.cache/harness-report')).filter((bucket) =>
          /^(part-\d+|models)$/.test(lastSegment(bucket))
        ),
        ...withEvidence(join(pkg, '.cache/health-report'), 2),
        ...withEvidence(join(pkg, '.cache/health-objectives-report'), 2),
      ])
    ),
  ];
}
