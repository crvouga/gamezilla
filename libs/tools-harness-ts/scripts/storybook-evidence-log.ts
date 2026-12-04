import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { jsonField } from './json-fields';
import { decodeBaselineLog, encodeBaselineLog } from './storybook-baseline-log';

export const STORYBOOK_RESULTS =
  'pkgs/ui-root-harness-ts/.cache/storybook-test-results/';
export const EVIDENCE_MANIFEST = `${STORYBOOK_RESULTS}relay-manifest.json`;

const FILE_LIMIT = 20 * 1024 * 1024;
const TOTAL_LIMIT = 512 * 1024 * 1024;

export function assertEvidenceFits(size: number, sentSoFar: number): void {
  if (size > FILE_LIMIT || sentSoFar + size > TOTAL_LIMIT)
    throw new Error('Evidence exceeds the bounded log transfer size');
}

export function assertEvidencePath(path: string): void {
  if (
    !path.startsWith(STORYBOOK_RESULTS) ||
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').some((part) => !part || part === '..' || part === '.') ||
    !/\.(png|webm|zip|json|md|txt)$/.test(path)
  )
    throw new Error(`Not a Storybook evidence path: ${path}`);
}

export function encodeEvidence(path: string, bytes: Uint8Array): string {
  assertEvidencePath(path);
  const record = {
    path,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    data: Buffer.from(bytes).toString('base64'),
  };
  return encodeBaselineLog(gzipSync(JSON.stringify(record)).toString('base64'));
}

type EvidenceRecordBody = {
  readonly path: string;
  readonly data: string;
  readonly sha256: string;
};

type FileDigest = { readonly path: string; readonly sha256: string };

type EvidenceManifest = {
  readonly runId: string;
  readonly files: readonly FileDigest[];
};

function isFileDigest(value: unknown): value is FileDigest {
  return (
    typeof jsonField(value, 'path') === 'string' &&
    typeof jsonField(value, 'sha256') === 'string'
  );
}

function parseEvidenceRecord(value: unknown): EvidenceRecordBody {
  const path = jsonField(value, 'path');
  const data = jsonField(value, 'data');
  const sha256 = jsonField(value, 'sha256');
  if (
    typeof path !== 'string' ||
    typeof data !== 'string' ||
    typeof sha256 !== 'string'
  )
    throw new Error('Malformed evidence record');
  return { path, data, sha256 };
}

function parseEvidenceManifest(value: unknown): EvidenceManifest | undefined {
  const runId = jsonField(value, 'runId');
  const files = jsonField(value, 'files');
  if (typeof runId !== 'string' || !Array.isArray(files)) return undefined;
  if (!files.every(isFileDigest)) return undefined;
  return { runId, files };
}

export function decodeEvidence(log: string): {
  path: string;
  bytes: Uint8Array;
  sha256: string;
} {
  const record = parseEvidenceRecord(
    JSON.parse(
      gunzipSync(Buffer.from(decodeBaselineLog(log), 'base64'), {
        maxOutputLength: 32 * 1024 * 1024,
      }).toString('utf8')
    )
  );
  assertEvidencePath(record.path);
  const bytes = Buffer.from(record.data, 'base64');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== record.sha256) throw new Error('Evidence checksum mismatch');
  return { path: record.path, bytes, sha256 };
}

function manifestMatches(
  manifest: EvidenceManifest,
  records: readonly FileDigest[]
): boolean {
  return (
    /^\d+$/.test(manifest.runId) &&
    records.length === manifest.files.length &&
    new Set(records.map((record) => record.path)).size === records.length &&
    records.every(
      (record, index) =>
        record.path === manifest.files[index]?.path &&
        record.sha256 === manifest.files[index]?.sha256
    )
  );
}

export function validateEvidenceManifest(
  last: ReturnType<typeof decodeEvidence> | undefined,
  records: readonly FileDigest[]
): string {
  if (last?.path !== EVIDENCE_MANIFEST)
    throw new Error('No final evidence manifest: incomplete transfer');
  const manifest = parseEvidenceManifest(
    JSON.parse(Buffer.from(last.bytes).toString('utf8'))
  );
  if (manifest === undefined || !manifestMatches(manifest, records))
    throw new Error('Evidence manifest does not match transferred files');
  return manifest.runId;
}
