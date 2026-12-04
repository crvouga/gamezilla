import { expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bool, list } from '@libs/infra-server-ts/wire-shape';
import { present } from '@pkgs/assert-root-shared-ts/present';

const tofu = Bun.spawnSync(['mise', 'which', 'tofu']).stdout.toString().trim();
const module = readFileSync(
  join(
    import.meta.dirname,
    '../../infra-shared-ts/tofu/modules/observability/main.tf'
  ),
  'utf8'
);

const condition = module.match(/condition\s*=\s*([^\n]+)/)?.[1];
if (condition === undefined) throw new Error('Stack postcondition missing');
if (
  !/^contains\(\s*\[(?:\s*"[^"\\]*"\s*,?)+\],\s*self\.status\s*\)\s*&&\s*self\.traces_status\s*==\s*"[^"\\]*"\s*$/.test(
    condition
  )
)
  throw new Error('Stack postcondition needs a new evaluation strategy');
const literals = [
  ...new Set(
    [...condition.matchAll(/"([^"\\]*)"/g)].map((m) => present(m[1], 'm[1]'))
  ),
];
const other = present(
  Array.from({ length: literals.length + 1 }, (_, count) =>
    '?'.repeat(count)
  ).find((candidate) => !literals.includes(candidate)),
  'a status value outside the postcondition literals'
);
const values = [...literals, other];
const inputs = values.flatMap((status) =>
  values.map((traces_status) => ({ status, traces_status }))
);

function evaluate(): readonly boolean[] {
  const result = Bun.spawnSync([tofu, 'console', '-no-color'], {
    cwd: import.meta.dirname,
    stdin: Buffer.from(
      `jsonencode([for self in ${JSON.stringify(inputs)} : ${condition}])\n`
    ),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  expect(result.stderr.toString()).toBe('');
  expect(result.exitCode).toBe(0);
  const encoded = JSON.parse(result.stdout.toString().trim());
  if (typeof encoded !== 'string')
    throw new Error('Expected OpenTofu JSON string');
  const decoded: unknown = JSON.parse(encoded);
  if (!list(bool)(decoded)) throw new Error('Expected OpenTofu boolean list');
  return decoded;
}

const outcomes = evaluate();
expect(outcomes).toHaveLength(inputs.length);

export function permits(stack: {
  status: string;
  traces_status: string;
}): boolean {
  const index = (value: string) =>
    values.indexOf(literals.includes(value) ? value : other);
  return present(
    outcomes[index(stack.status) * values.length + index(stack.traces_status)],
    'outcomes[ index(stack.status) * values.length + index(stack.traces_status) ]'
  );
}
