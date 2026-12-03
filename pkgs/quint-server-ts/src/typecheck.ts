// @io-wall-ok process

import { spawnSync } from 'node:child_process';

import { QUINT_CLI } from './simulate';

export type TypecheckResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly output: string };

export function typecheck(specPath: string): TypecheckResult {
  const result = spawnSync(
    process.execPath,
    [QUINT_CLI, 'typecheck', specPath],
    { encoding: 'utf8' }
  );
  if (result.status === 0) return { ok: true };
  const output = [
    `quint typecheck ${specPath} failed:`,
    result.error?.message ?? '',
    result.stdout.trim(),
    result.stderr.trim(),
  ]
    .filter((part) => part.length > 0)
    .join('\n');
  return { ok: false, output };
}
