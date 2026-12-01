import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Step = {
  readonly uses?: string;
  readonly name?: string;
  readonly env?: Record<string, string>;
};
type Job = {
  readonly outputs?: Record<string, string>;
  readonly steps: readonly Step[];
};

const deploy = Bun.YAML.parse(
  readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/deploy.yml'),
    'utf8'
  )
) as { jobs: Record<string, Job> };

// regression: release-version-id-masked-output
test('the uploaded version id reaches promotion as an artifact, never as a job output', () => {
  const build = deploy.jobs['release-build']!;
  expect(Object.keys(build.outputs ?? {})).toEqual(['mode']);
  const handOver = build.steps.find((step) =>
    step.name?.startsWith('Hand the')
  );
  expect(handOver?.uses).toMatch(/^actions\/upload-artifact@/);
  const promote = deploy.jobs['release-promote']!;
  const fetched = promote.steps.findIndex((step) =>
    step.uses?.startsWith('actions/download-artifact@')
  );
  const switched = promote.steps.findIndex((step) =>
    step.name?.startsWith('Switch traffic')
  );
  expect(fetched).toBeGreaterThanOrEqual(0);
  expect(fetched).toBeLessThan(switched);
  expect(promote.steps[switched]?.env?.['VERSION_ID']).toBeUndefined();
});
