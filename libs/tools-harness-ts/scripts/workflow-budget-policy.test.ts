import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type CiBudgets, parseCiBudgets } from './ci-budgets';
import {
  type WorkflowSources,
  workflowBudgetViolations,
} from './workflow-budget-policy';

const ROOT = join(import.meta.dirname, '../../..');
const WORKFLOWS = join(ROOT, '.github/workflows');

function budgets(): CiBudgets {
  return parseCiBudgets(
    readFileSync(join(ROOT, 'libs/tools-harness-ts/ci-budgets.json'), 'utf8')
  );
}

function repository(): WorkflowSources {
  return Object.fromEntries(
    readdirSync(WORKFLOWS)
      .filter((file) => file.endsWith('.yml'))
      .map((file) => [file, readFileSync(join(WORKFLOWS, file), 'utf8')])
  );
}

function withWorkflow(file: string, source: string): WorkflowSources {
  return { ...repository(), [file]: source };
}

function violations(sources: WorkflowSources): string {
  return workflowBudgetViolations(budgets(), sources).join('\n');
}

function boundWorkflowFiles(): string[] {
  return Object.values(budgets().stages).flatMap((stage) =>
    stage.workflows
      .filter((binding) => binding.platform !== true)
      .map((binding) => binding.file)
  );
}

describe('the repository workflows', () => {
  test('every workflow belongs to a stage and honors its budget', () => {
    expect(workflowBudgetViolations(budgets(), repository())).toEqual([]);
  });

  test('every workflow file is bound by exactly the stages that list it', () => {
    const bound = new Set(boundWorkflowFiles());
    expect([...bound].sort()).toEqual(Object.keys(repository()).sort());
  });
});

const pr = repository()['verify-pr.yml'] ?? '';

describe('a workflow that tries to escape its budget', () => {
  test('a new workflow without a stage is refused', () => {
    expect(
      violations(
        withWorkflow(
          'extra.yml',
          'on: push\njobs:\n  a:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 1\n    steps: []\n'
        )
      )
    ).toContain('extra.yml: belongs to no CI stage');
  });

  test('a job without timeout-minutes is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace('    timeout-minutes: 2\n', '')
        )
      )
    ).toContain('declare timeout-minutes');
  });

  test('a timeout above the stage ceiling is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace('timeout-minutes: 2', 'timeout-minutes: 3')
        )
      )
    ).toContain('timeout-minutes 3 exceeds the 2 minute stage ceiling');
  });

  test('a stage stop that differs from the budget file is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace("STAGE_SECONDS: '116'", "STAGE_SECONDS: '200'")
        )
      )
    ).toContain('STAGE_SECONDS 200 differs from the stage stop of 116s');
  });
});

describe('a workflow that tries to escape its budget', () => {
  test('removing the admission check is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr
            .replace('id: budget', 'id: other')
            .replace("STAGE_SECONDS: '116'", 'OTHER: x')
        )
      )
    ).toContain('check the remaining stage time');
  });

  test('continue-on-error on a verification step is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace(
            '      - name: Run the pull request gate\n',
            '      - name: Run the pull request gate\n        continue-on-error: true\n'
          )
        )
      )
    ).toContain(
      'continue-on-error can turn a failed or timed out step into a pass'
    );
  });
});

describe('a workflow that tries to escape its budget', () => {
  test('renaming a required check cannot silently drop it from verification', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace('name: verify:end', 'name: optional')
        )
      )
    ).toContain('expected exactly one required check named verify:end');
  });

  test('a skippable required check is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace(
            '    if: always() && !cancelled()\n',
            "    if: github.actor != 'bot'\n"
          )
        )
      )
    ).toContain('a skipped required check counts as a pass');
  });

  test('a pull request run that no longer cancels superseded work is refused', () => {
    expect(
      violations(
        withWorkflow(
          'verify-pr.yml',
          pr.replace('cancel-in-progress: true', 'cancel-in-progress: false')
        )
      )
    ).toContain('a newer push must cancel the superseded run');
  });
});

describe('serialized deployment sections', () => {
  const deploy = repository()['deploy.yml'] ?? '';

  test('a promotion that may be cancelled is refused', () => {
    const changed = deploy.replace(
      /(group: deploy-promote\n\s+)cancel-in-progress: false/,
      '$1cancel-in-progress: true'
    );
    expect(changed).not.toBe(deploy);
    expect(violations(withWorkflow('deploy.yml', changed))).toContain(
      'a promotion in flight must never be cancelled'
    );
  });

  test('a build that shares one group across commits is refused', () => {
    const changed = deploy.replace(
      /group: release-build-\$\{\{ github\.sha \}\}/,
      'group: release-build'
    );
    expect(changed).not.toBe(deploy);
    expect(violations(withWorkflow('deploy.yml', changed))).toContain(
      'must not share a concurrency group across commits'
    );
  });
});
