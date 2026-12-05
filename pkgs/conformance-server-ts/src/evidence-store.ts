// @io-wall-ok filesystem process locale

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import type {
  EvidenceRecord,
  Obligation,
} from '@pkgs/conformance-shared-ts/evidence';
import {
  evidenceKey,
  isEvidenceRecord,
  sha256,
} from '@pkgs/conformance-shared-ts/evidence';
import type { VariantRequirements } from '@pkgs/conformance-shared-ts/variants';
import { isVariantRequirements } from '@pkgs/conformance-shared-ts/variants';
import { renameReplacing } from '@pkgs/fs-server-ts/rename-replacing';

export function evidenceDir(reportDir: string): string {
  return join(reportDir, 'evidence');
}

export function recordEvidence(
  reportDir: string,
  record: EvidenceRecord
): void {
  const dir = evidenceDir(reportDir);
  mkdirSync(dir, { recursive: true });
  const ids = record.obligations
    .map((obligation) => obligation.id)
    .sort()
    .join('\n');
  const name = `${evidenceKey(record.specUri)}.${sha256(ids).slice(0, 16)}.json`;
  const file = join(dir, name);
  const temporary = `${file}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`);
  renameReplacing(temporary, file);
}

function readRecord(file: string): EvidenceRecord | null {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    parsed = null;
  }
  return isEvidenceRecord(parsed) ? parsed : null;
}

export function readEvidence(reportDir: string): {
  readonly records: readonly EvidenceRecord[];
  readonly malformed: readonly string[];
} {
  const dir = evidenceDir(reportDir);
  if (!existsSync(dir)) return { records: [], malformed: [] };
  const merged = new Map<string, EvidenceRecord>();
  const malformed: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue;
    const record = readRecord(join(dir, name));
    if (record === null) {
      malformed.push(join(dir, name));
      continue;
    }
    const key = `${record.specUri}\n${record.specSha256}\n${record.packageName}`;
    const earlier = merged.get(key);
    merged.set(
      key,
      earlier === undefined
        ? { ...record, obligations: sortObligations(record.obligations) }
        : {
            ...earlier,
            obligations: mergeObligations(
              earlier.obligations,
              record.obligations
            ),
          }
    );
  }
  const records = [...merged.values()].sort((a, b) =>
    a.specUri.localeCompare(b.specUri)
  );
  return { records, malformed };
}

function sortObligations(
  obligations: readonly Obligation[]
): readonly Obligation[] {
  return [...obligations].sort((a, b) => a.id.localeCompare(b.id));
}

function mergeObligations(
  earlier: readonly Obligation[],
  later: readonly Obligation[]
): readonly Obligation[] {
  const byId = new Map<string, Obligation>();
  for (const obligation of [...earlier, ...later]) {
    byId.set(obligation.id, obligation);
  }
  return sortObligations([...byId.values()]);
}

function variantsDir(reportDir: string): string {
  return join(reportDir, 'variants');
}

export function recordVariantRequirements(
  reportDir: string,
  requirements: VariantRequirements
): void {
  const dir = variantsDir(reportDir);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${evidenceKey(requirements.packageName)}.json`);
  const temporary = `${file}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(requirements, null, 2)}\n`);
  renameReplacing(temporary, file);
}

export function readVariantRequirements(reportDir: string): {
  readonly requirements: readonly VariantRequirements[];
  readonly malformed: readonly string[];
} {
  const dir = variantsDir(reportDir);
  if (!existsSync(dir)) return { requirements: [], malformed: [] };
  const requirements: VariantRequirements[] = [];
  const malformed: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue;
    const file = join(dir, name);
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      parsed = null;
    }
    if (isVariantRequirements(parsed)) requirements.push(parsed);
    else malformed.push(file);
  }
  return { requirements, malformed };
}
