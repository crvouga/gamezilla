import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const LABELS = join(
  REPO_ROOT,
  'libs/infra-shared-ts/tofu/modules/repository/labels'
);

const CREATORS: readonly { file: string; label: string }[] = [
  {
    file: 'libs/tools-harness-ts/scripts/ci-failure-issue.ts',
    label: 'ci-failure',
  },
  {
    file: 'libs/tools-harness-ts/scripts/ci-run-sweep.ts',
    label: 'ci-failure',
  },
  { file: '.github/workflows/ci-failure-issues.yml', label: 'ci-failure' },
  {
    file: 'libs/observability-server-ts/scripts/slo-failure-issues.ts',
    label: 'slo-failure',
  },
];

function declared(name: string): { color: string; description: string } {
  const parsed: unknown = JSON.parse(
    readFileSync(join(LABELS, `${name}.json`), 'utf8')
  );
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    !('color' in parsed) ||
    !('description' in parsed) ||
    typeof parsed.color !== 'string' ||
    typeof parsed.description !== 'string'
  )
    throw new Error(`${name}.json must declare a color and a description`);
  return { color: parsed.color, description: parsed.description };
}

for (const { file, label } of CREATORS) {
  test(`${file} creates ${label} exactly as OpenTofu declares it`, () => {
    const source = readFileSync(join(REPO_ROOT, file), 'utf8');
    const { color, description } = declared(label);
    expect(source).toMatch(
      new RegExp(`(?:'--color',\\s*|color:\\s*)'${color}'`)
    );
    expect(source).toContain(`'${description}'`);
    expect(source).not.toMatch(/'[0-9A-F]{6}'/);
  });
}
