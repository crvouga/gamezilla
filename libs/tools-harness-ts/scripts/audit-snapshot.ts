// @io-wall-ok clock filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { redactSecrets } from './verify-shard-stream';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export const AUDIT_SNAPSHOT = '.cache/verify-ci/audit.json';
export type AuditSnapshot = {
  version: 1;
  status: number;
  advisories: unknown;
  error?: string;
  reported?: number;
};

export const ADVISORIES_ENV = 'VERIFY_ADVISORIES';

export function advisoryMode(env: NodeJS.ProcessEnv): 'enforce' | 'report' {
  const mode = env[ADVISORIES_ENV]?.trim() ?? '';
  if (mode === '' || mode === 'enforce') return 'enforce';
  if (mode === 'report') return 'report';
  throw new Error(`${ADVISORIES_ENV}=${mode} is not enforce or report`);
}

export function recordVerdict(
  snapshot: AuditSnapshot,
  mode: 'enforce' | 'report'
): AuditSnapshot {
  if (mode === 'enforce' || snapshot.status === 0) return snapshot;
  return { ...snapshot, status: 0, reported: snapshot.status };
}

function sortedKeys(_key: string, value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  );
}

function ordered(value: unknown): unknown {
  const text = JSON.stringify(value, sortedKeys);
  const parsed: unknown = JSON.parse(text ?? 'null');
  return parsed;
}

export function captureAudit(
  root: string,
  env: NodeJS.ProcessEnv = process.env
): number {
  const mode = advisoryMode(env);
  const started = process.hrtime.bigint();
  const result = spawnSync(
    process.execPath,
    ['audit', '--audit-level', 'high', '--json'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: 300_000,
    }
  );
  let snapshot: AuditSnapshot;
  try {
    snapshot = {
      version: 1,
      status: result.status ?? 1,
      advisories: ordered(JSON.parse(result.stdout)),
    };
  } catch {
    snapshot = {
      version: 1,
      status: 1,
      advisories: null,
      error: redactSecrets(
        result.error?.message ??
          result.stderr ??
          'Registry produced no structured audit evidence',
        env
      ),
    };
  }
  snapshot = recordVerdict(snapshot, mode);
  const path = join(root, AUDIT_SNAPSHOT);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(snapshot));
  const milliseconds = Number(process.hrtime.bigint() - started) / 1e6;
  printLine(
    `Current advisory evidence: ${milliseconds.toFixed(1)}ms; verdict ${snapshot.status}${snapshot.reported === undefined ? '' : ` (registry ${snapshot.reported}, reported not enforced)`}; no task hashes depend on fetch time`
  );
  return milliseconds;
}
