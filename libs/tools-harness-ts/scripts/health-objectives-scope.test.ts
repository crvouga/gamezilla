import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const workflow = Bun.YAML.parse(
  readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/health.yml'),
    'utf8'
  )
) as {
  jobs: Record<string, { if?: string; needs?: string[] }>;
};

function runsObjective(ref: string, cancelled = false) {
  const condition = workflow.jobs['health-objectives']!.if!;
  // Evaluate the workflow's conjunction of these context predicates.
  // Reject unfamiliar syntax so a workflow change cannot silently pass.
  const predicates: Record<string, boolean> = {
    '!cancelled()': !cancelled,
    "github.ref == 'refs/heads/main'": ref === 'refs/heads/main',
  };
  const clauses = condition.replace(/^\$\{\{\s*|\s*\}\}$/g, '').split(' && ');
  for (const clause of clauses) {
    if (!Object.hasOwn(predicates, clause))
      throw new Error(`Unsupported Health condition: ${clause}`);
  }
  return clauses.every((clause) => predicates[clause]);
}

// regression: health-objectives-on-pull-request
test('historical availability does not mark the hosting fix PR as failed', () => {
  expect(runsObjective('refs/heads/fix/health-objectives-host-space')).toBe(
    false
  );
  expect(runsObjective('refs/pull/149/merge')).toBe(false);
});

test('only main measures historical availability', () => {
  assertProperty(
    'historical availability belongs to main',
    fc.property(
      fc.oneof(fc.constant('refs/heads/main'), fc.string()),
      fc.boolean(),
      (ref, cancelled) => {
        expect(runsObjective(ref, cancelled)).toBe(
          ref === 'refs/heads/main' && !cancelled
        );
      }
    )
  );
});

test('main still measures after live probes finish and branch probes remain enabled', () => {
  expect(workflow.jobs['health-objectives']!.needs).toEqual(['health-prd']);
  expect(workflow.jobs['health-prd']!.if).toBe(
    "needs.health-idle.outputs.idle == 'true'"
  );
  expect(runsObjective('refs/heads/main')).toBe(true);
});

// regression: deploy-and-health-share-the-environment
test('a scheduled check yields to a release under way', () => {
  const health = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/health.yml'),
    'utf8'
  );
  expect(health).toContain('--workflow deploy.yml');
  expect(health).toContain('"$GH_EVENT" = "schedule"');
});
