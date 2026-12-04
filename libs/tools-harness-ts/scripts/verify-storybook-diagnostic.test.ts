import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { asRecord, asStringMap, requiredField } from './json-checks';
import { isJsonRecord, jsonField } from './json-fields';
import { STORYBOOK_PARTS } from './turbo-ci-run';
import { readTurboTasks } from './turbo-config';
import {
  failedGroups,
  nightlyGroupNames,
  nightlyGroups,
  tracksNightlyIssue,
} from './verify-nightly-verdict';
import { verifyAggregatorTasks } from './verify-profile';

type Step = {
  name?: string;
  if?: string;
  run?: string;
  uses?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
};

type NightlyJob = { if?: string; 'runs-on'?: string; steps?: Step[] };

type NightlyWorkflow = {
  on: { workflow_dispatch: { inputs: Record<string, { default?: unknown }> } };
  jobs: Record<string, NightlyJob>;
};

const STEP_TEXT_FIELDS = ['name', 'if', 'run', 'uses'] as const;

function isStep(value: unknown): value is Step {
  return (
    isJsonRecord(value) &&
    STEP_TEXT_FIELDS.every((field) => {
      const text = jsonField(value, field);
      return text === undefined || typeof text === 'string';
    }) &&
    ['env', 'with'].every((field) => {
      const record = jsonField(value, field);
      return record === undefined || isJsonRecord(record);
    })
  );
}

function isNightlyJob(value: unknown): value is NightlyJob {
  const steps = jsonField(value, 'steps');
  return (
    isJsonRecord(value) &&
    (steps === undefined || (Array.isArray(steps) && steps.every(isStep)))
  );
}

function stepsOf(job: NightlyJob, what: string): Step[] {
  return present(job.steps, `${what} steps`);
}

function isNightlyWorkflow(value: unknown): value is NightlyWorkflow {
  const inputs = jsonField(
    jsonField(jsonField(value, 'on'), 'workflow_dispatch'),
    'inputs'
  );
  const jobs = jsonField(value, 'jobs');
  return (
    isJsonRecord(inputs) &&
    Object.values(inputs).every(isJsonRecord) &&
    isJsonRecord(jobs) &&
    Object.values(jobs).every(isNightlyJob)
  );
}

function nightlyWorkflow(): NightlyWorkflow {
  const parsed: unknown = Bun.YAML.parse(
    readFileSync(
      new URL('../../../.github/workflows/verify-nightly.yml', import.meta.url),
      'utf8'
    )
  );
  if (!isNightlyWorkflow(parsed))
    throw new TypeError('verify-nightly.yml has an unexpected workflow shape');
  return parsed;
}

const workflow = nightlyWorkflow();

test("the Storybook diagnostic runs the gate's browser states, or the selected ones, and authors nothing", () => {
  const job = present(
    workflow.jobs['verify-nightly-storybook'],
    "workflow.jobs['verify-nightly-storybook']"
  );
  expect(job.if).toBe(
    "${{ github.event_name == 'workflow_dispatch' && inputs.group == 'storybook' }}"
  );
  expect(job['runs-on']).toBe('ubuntu-24.04');
  expect(
    Object.keys(workflow.on.workflow_dispatch.inputs).filter((input) =>
      input.includes('baseline')
    )
  ).toEqual([]);
  expect(
    stepsOf(job, 'verify-nightly-storybook').filter((step) =>
      step.run?.includes('--update-snapshots')
    )
  ).toEqual([]);
  expect(
    stepsOf(job, 'verify-nightly-storybook').find((step) =>
      [
        'turbo run',
        ...Array.from(
          { length: STORYBOOK_PARTS },
          (_, part) => ` ci:storybook:${String(part)}`
        ),
      ].every((part) => step.run?.includes(part))
    )?.if
  ).toBe('${{ !inputs.storybook-evidence-run && !inputs.storybook-pattern }}');
  // regression: storybook-diagnostic-ignores-pattern
  const selected = stepsOf(job, 'verify-nightly-storybook').find(
    (step) => step.name === 'Check selected Storybook states'
  );
  expect(selected?.if).toBe(
    "${{ !inputs.storybook-evidence-run && inputs.storybook-pattern != '' }}"
  );
  expect(selected?.run).toBe(
    'bun run storybook:test --grep "$STORYBOOK_PATTERN"'
  );
  expect(
    readTurboTasks()['@pkgs/ui-root-harness-ts#storybook:test']?.cache
  ).toBe(false);
  const upload = present(
    stepsOf(job, 'verify-nightly-storybook').find((step) =>
      step.uses?.startsWith('actions/upload-artifact@')
    ),
    "job.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@') )"
  );
  expect(upload.if).toBe(
    '${{ always() && !cancelled() && !inputs.storybook-evidence-run }}'
  );
  expect(String(upload.with?.['name'])).toContain('verify-nightly-storybook-');
});

test('manual Storybook diagnostics preserve every ordinary nightly gate', () => {
  const ordinary = Object.fromEntries(
    Object.keys(workflow.jobs)
      .filter(
        (job) =>
          job !== 'verify-nightly-end' && job !== 'verify-nightly-pr-load'
      )
      .map((job) => [job, { result: 'success' }])
  );
  const skipped = {
    ...ordinary,
    'verify-nightly-storybook': { result: 'skipped' },
  };
  expect(nightlyGroups(skipped)).toHaveLength(nightlyGroupNames().length);
  expect(failedGroups(nightlyGroups(skipped))).toEqual([]);
  expect(nightlyGroupNames('storybook')).toEqual(['storybook']);
  expect(tracksNightlyIssue('storybook', 'refs/heads/main')).toBe(false);
  for (const result of [undefined, 'skipped', 'failure', 'cancelled']) {
    const needs = {
      ...ordinary,
      'verify-nightly-storybook': result === undefined ? {} : { result },
    };
    expect(failedGroups(nightlyGroups(needs, 'storybook'))).toHaveLength(1);
  }
  expect(
    failedGroups(
      nightlyGroups({
        ...ordinary,
        'verify-nightly-storybook': { result: 'failure' },
      })
    )
  ).toHaveLength(1);
});

test('a visual verdict requires successful completion of every scheduled matrix', () => {
  const visual = Object.keys(workflow.jobs).filter((job) =>
    job.startsWith('verify-nightly-visual')
  );
  const success = Object.fromEntries(
    visual.map((job) => [job, { result: 'success' }])
  );
  for (const selection of ['all', 'visual']) {
    const groups = (needs: typeof success) =>
      nightlyGroups(needs, selection).filter((group) =>
        group.name.startsWith('visual')
      );
    expect(groups(success).map(({ name, result }) => [name, result])).toEqual([
      ['visual', 'success'],
    ]);
    for (const job of visual) {
      const missing = { ...success };
      delete missing[job];
      expect(groups(missing)[0]?.result).toBe('missing');
      for (const result of ['failure', 'cancelled', 'skipped'])
        expect(groups({ ...success, [job]: { result } })[0]?.result).toBe(
          result
        );
    }
  }
});

test('all eight visual partitions execute the same browser checks and the MCP server runs once', () => {
  const partition = '@pkgs/ui-root-harness-ts#storybook:partition';
  const mcp = '@pkgs/ui-root-harness-ts#storybook:mcp:test';
  for (let index = 1; index <= 8; index++) {
    expect(
      verifyAggregatorTasks('verify-nightly:visual', [], `${index}/8`)
    ).toEqual(index === 1 ? [partition, mcp] : [partition]);
  }
  expect(verifyAggregatorTasks('verify-nightly:visual', [])).toEqual([
    partition,
    mcp,
  ]);
  const root = new URL('../../../pkgs/ui-root-harness-ts/', import.meta.url);
  const scripts = requiredField(
    asRecord(
      JSON.parse(readFileSync(new URL('package.json', root), 'utf8')),
      'package.json'
    ),
    'scripts',
    asStringMap,
    'package.json'
  );
  const task = present(
    readTurboTasks()[partition],
    'readTurboTasks()[partition]'
  );
  expect(scripts['storybook:partition']).toBe(scripts['storybook:test']);
  expect(task.cache ?? true).toBe(true);
  expect(task).toMatchObject({
    dependsOn: ['storybook:build'],
    env: expect.arrayContaining([
      'STORYBOOK_SHARD',
      'PWTEST_SHARD_WEIGHTS',
      'BUN_CHROME_PATH',
    ]),
    inputs: expect.arrayContaining([
      '$TURBO_DEFAULT$',
      '$TURBO_ROOT$/turbo-platform-key.json',
    ]),
  });
});

// regression: storybook-evidence-export-missing-gh-token
test('retained Storybook evidence can authenticate its GitHub artifact lookup', () => {
  const step = stepsOf(
    present(
      workflow.jobs['verify-nightly-storybook'],
      "workflow.jobs['verify-nightly-storybook']"
    ),
    'verify-nightly-storybook'
  ).find((step) => step.name === 'Export retained Storybook evidence only');
  expect(step?.env?.['GH_TOKEN']).toBe('${{ github.token }}');
});
