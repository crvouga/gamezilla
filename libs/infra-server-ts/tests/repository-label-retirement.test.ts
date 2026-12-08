import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseShape, shape, text } from '@libs/infra-server-ts/wire-shape';
import { parseConfig, parseExpression } from '@libs/infra-shared-ts/hcl-parse';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { repositoryPolicyRetirementDenials } from '@libs/infra-shared-ts/repository-policy';
import {
  movedSources,
  RETIREMENT_FILE,
  retiredAddresses,
  retirementDenials,
} from '@libs/infra-shared-ts/retirement';

const TOFU = join(import.meta.dirname, '../../infra-shared-ts/tofu');
const SOURCE_ADDRESS =
  'module.repository.github_issue_label.this["needs-human"]';

function bootstrapRetirementSources(): readonly string[] {
  const bootstrapDir = join(TOFU, 'stacks/bootstrap');
  return readdirSync(bootstrapDir)
    .filter((file) => RETIREMENT_FILE.test(file))
    .map((file) => readFileSync(join(bootstrapDir, file), 'utf8'));
}

function evaluateStatefulPolicy(plan: PlanJson): number | null {
  const conftest = Bun.spawnSync(['mise', 'which', 'conftest'])
    .stdout.toString()
    .trim();
  const result = spawnSync(
    conftest,
    ['test', '--policy', join(TOFU, '../policy'), '--namespace', 'main', '-'],
    { input: JSON.stringify(plan), encoding: 'utf8' }
  );
  return result.status;
}

test('removed needs-human label is moved and forgotten in bootstrap retirement config', () => {
  const labelDir = join(TOFU, 'modules/repository/labels');
  const labelNames = readdirSync(labelDir).map(
    (file) =>
      parseShape(
        shape({ name: text }),
        JSON.parse(readFileSync(join(labelDir, file), 'utf8')),
        file
      ).name
  );
  expect(labelNames).not.toContain('needs-human');

  const sources = bootstrapRetirementSources();
  expect(movedSources(sources)).toContain(SOURCE_ADDRESS);
  expect(retiredAddresses(sources)).toContain('github_issue_label.retired');
  expect(repositoryPolicyRetirementDenials(movedSources(sources))).toEqual([]);

  const blocks = sources.flatMap((source) => parseConfig(source).blocks);
  const moved = blocks.find(
    (block) =>
      block.type === 'moved' &&
      Bun.deepEquals(
        block.body.attributes.get('from'),
        parseExpression(SOURCE_ADDRESS)
      )
  );
  expect(moved?.body.attributes.get('to')).toEqual(
    parseExpression('github_issue_label.retired["needs-human"]')
  );

  const removed = blocks.find(
    (block) =>
      block.type === 'removed' &&
      Bun.deepEquals(
        block.body.attributes.get('from'),
        parseExpression('github_issue_label.retired')
      )
  );
  const lifecycle = removed?.body.blocks.find(
    (block) => block.type === 'lifecycle'
  );
  expect(lifecycle?.body.attributes.get('destroy')).toEqual({
    kind: 'literal',
    value: false,
  });
});

test('forgetting the retired needs-human label passes policy while deleting it is refused', () => {
  const forgetPlan: PlanJson = {
    resource_changes: [
      {
        address: 'github_issue_label.retired["needs-human"]',
        mode: 'managed',
        type: 'github_issue_label',
        change: { actions: ['forget'] },
      },
    ],
  };
  expect(retirementDenials(forgetPlan)).toEqual([]);
  expect(evaluateStatefulPolicy(forgetPlan)).toBe(0);

  const deletePlan: PlanJson = {
    resource_changes: [
      {
        address: SOURCE_ADDRESS,
        mode: 'managed',
        type: 'github_issue_label',
        change: { actions: ['delete'] },
      },
    ],
  };
  expect(evaluateStatefulPolicy(deletePlan)).not.toBe(0);
});
