import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  budgetInvariantViolations,
  type CiBudgets,
  looseningViolations,
  MANDATED_MAX_SECONDS,
  stageForJob,
  stageForRun,
} from './ci-budgets';
import {
  type Draft,
  editBudgets,
  loadBudgets,
  REPOSITORY_ROOT,
  serializedJobOf,
  stageOf,
} from './ci-budgets-fixture';

const ROOT = REPOSITORY_ROOT;
const load = loadBudgets;
const edit = editBudgets;

function requiredCheckContext(text: string): string {
  const parsed: unknown = JSON.parse(text);
  const context =
    typeof parsed === 'object' && parsed !== null && 'context' in parsed
      ? parsed.context
      : undefined;
  if (typeof context !== 'string')
    throw new Error('required check has no context');
  return context;
}

function requiredCheckContexts(): string[] {
  const directory = join(
    ROOT,
    'libs/infra-shared-ts/tofu/modules/repository/required-checks'
  );
  return readdirSync(directory)
    .map((file) =>
      requiredCheckContext(readFileSync(join(directory, file), 'utf8'))
    )
    .sort();
}

describe('the budget file', () => {
  test('keeps the mandated absolute maximums', () => {
    const budgets = load();
    expect(MANDATED_MAX_SECONDS).toEqual({
      pr: 120,
      release: 300,
      nightly: 3600,
    });
    expect(budgets.mandatedMaxSeconds).toEqual(MANDATED_MAX_SECONDS);
    expect(budgets.stages['pr']?.ceilingSeconds).toBeLessThanOrEqual(120);
    expect(budgets.stages['release']?.ceilingSeconds).toBeLessThanOrEqual(300);
    expect(budgets.stages['nightly']?.ceilingSeconds).toBeLessThanOrEqual(3600);
  });

  test('keeps the mandated target ranges', () => {
    const { stages } = load();
    expect(stages['pr']?.targetSeconds).toEqual({ min: 30, max: 60 });
    expect(stages['release']?.targetSeconds).toEqual({ min: 120, max: 180 });
    expect(stages['nightly']?.targetSeconds).toEqual({ min: 900, max: 1800 });
  });

  test('satisfies every invariant', () => {
    expect(budgetInvariantViolations(load())).toEqual([]);
  });

  test('names exactly the checks the main ruleset requires', () => {
    expect(Object.keys(load().requiredChecks).sort()).toEqual(
      requiredCheckContexts()
    );
  });
});

describe('the budget file rejects edits that break an invariant', () => {
  // regression: release-budget-above-mandated-ceiling
  test('a ceiling above the mandated maximum is refused', () => {
    const budgets = edit((d) => {
      stageOf(d, 'release').ceilingSeconds = 301;
    });
    expect(budgetInvariantViolations(budgets).join('\n')).toContain(
      'release: ceiling 301s exceeds the mandated 300s'
    );
  });

  test('a command stop at or after the ceiling is refused', () => {
    const budgets = edit((d) => {
      stageOf(d, 'pr').stopSeconds = 120;
    });
    expect(budgetInvariantViolations(budgets).join('\n')).toContain(
      'pr: commands must stop before the ceiling'
    );
  });

  test('a stage that slips out of the mandated set is refused', () => {
    const budgets = edit((d) => {
      delete d.stages['nightly'];
    });
    expect(budgetInvariantViolations(budgets).join('\n')).toContain(
      'nightly: the stage is missing'
    );
  });

  test('one workflow job cannot belong to two stages', () => {
    const budgets = edit((d) => {
      stageOf(d, 'reporting').workflows.push({ file: 'verify-pr.yml' });
    });
    expect(budgetInvariantViolations(budgets).join('\n')).toContain(
      'verify-pr.yml'
    );
  });

  test('a throughput requirement below 500 a day is refused', () => {
    const budgets = edit((d) => {
      d.throughput.requiredDeploymentsPerDay = 499;
    });
    expect(budgetInvariantViolations(budgets).join('\n')).toContain('500');
  });

  test('a rollback allowance above 30 seconds is refused', () => {
    const budgets = edit((d) => {
      d.throughput.rollbackSeconds = 31;
    });
    expect(budgetInvariantViolations(budgets).join('\n')).toContain('30s');
  });
});

describe('stage lookup', () => {
  const budgets = load();

  test('pull request and nightly runs map to their stage', () => {
    expect(
      stageForRun(budgets, {
        file: 'verify-pr.yml',
        displayTitle: 'Verify PR · pr #4',
      })?.name
    ).toBe('pr');
    expect(
      stageForRun(budgets, {
        file: 'verify-nightly.yml',
        displayTitle: 'Verify Nightly · diagnostic gate',
      })?.name
    ).toBe('nightly');
  });

  test('a release and a rollback share a file but not a stage', () => {
    expect(
      stageForRun(budgets, {
        file: 'deploy.yml',
        displayTitle: 'Release · push',
      })?.name
    ).toBe('release');
    expect(
      stageForRun(budgets, {
        file: 'deploy.yml',
        displayTitle: 'Release · rollback',
      })?.name
    ).toBe('rollback');
  });

  test('a workflow outside every stage has no budget', () => {
    expect(
      stageForRun(budgets, { file: 'new.yml', displayTitle: 'New' })
    ).toBeUndefined();
    expect(stageForJob(budgets, 'new.yml', 'job')).toBeUndefined();
  });
});

type LooseningChange = (draft: Draft<CiBudgets>) => void;

const LOOSENING_REFUSALS: [string, LooseningChange, string][] = [
  [
    'a higher ceiling',
    (d) => {
      stageOf(d, 'pr').ceilingSeconds = 121;
    },
    'pr ceiling rose',
  ],
  [
    'a later stop',
    (d) => {
      stageOf(d, 'release').stopSeconds = 295;
    },
    'release stop rose',
  ],
  [
    'a longer target',
    (d) => {
      stageOf(d, 'pr').targetSeconds.max = 90;
    },
    'pr target maximum rose',
  ],
  [
    'a removed stage',
    (d) => {
      delete d.stages['health'];
    },
    'stage health was removed',
  ],
  [
    'an uncovered workflow',
    (d) => {
      stageOf(d, 'pr').workflows = [];
    },
    'pr no longer covers verify-pr.yml',
  ],
  [
    'no cancellation',
    (d) => {
      stageOf(d, 'nightly').cancelOnBreach = false;
    },
    'nightly no longer cancels',
  ],
  [
    'fewer deployments',
    (d) => {
      d.throughput.requiredDeploymentsPerDay = 400;
    },
    'requiredDeploymentsPerDay fell',
  ],
  [
    'a slower rollback',
    (d) => {
      d.throughput.rollbackSeconds = 45;
    },
    'rollbackSeconds rose',
  ],
  [
    'a longer serialized section',
    (d) => {
      serializedJobOf(d, 'release-promote').budgetSeconds = 90;
    },
    'release-promote serialized budget rose',
  ],
  [
    'a dropped required check',
    (d) => {
      delete d.requiredChecks['budget:guard'];
    },
    'budget:guard was removed',
  ],
  [
    'a stage that stops force-cancelling',
    (d) => {
      stageOf(d, 'pr').forceCancel = false;
    },
    'pr no longer force-cancels',
  ],
];

describe('loosening', () => {
  const base = load();

  test('an unchanged file loosens nothing', () => {
    expect(looseningViolations(base, load())).toEqual([]);
  });

  test('a lower ceiling and a shorter serialized section tighten', () => {
    const head = edit((d) => {
      stageOf(d, 'pr').ceilingSeconds = 100;
      stageOf(d, 'pr').stopSeconds = 90;
      serializedJobOf(d, 'release-promote').budgetSeconds = 30;
    });
    expect(looseningViolations(base, head)).toEqual([]);
  });

  test.each(LOOSENING_REFUSALS)('%s is refused', (_name, change, expected) => {
    expect(looseningViolations(base, edit(change)).join('\n')).toContain(
      expected
    );
  });
});
