import { expect, test } from 'bun:test';
import { evaluate } from '@libs/infra-shared-ts/hcl-eval';
import { parseConfig, parseExpression } from '@libs/infra-shared-ts/hcl-parse';
import { sourceFiles } from '@libs/infra-shared-ts/infra-source';
import manifest from '../tofu/stacks/foundation/secrets.json';

test.each([
  {
    stack: 'fleet',
    target: 'github_actions_environment_variable.shared_data',
    variables: manifest.shared_derived_variables,
  },
  {
    stack: 'foundation',
    target: 'module.secrets.github_actions_environment_variable.managed',
    variables: manifest.derived_variables,
  },
])(
  '$stack imports its existing production variables',
  async ({ stack, target, variables }) => {
    const source = await Bun.file(
      new URL(`../tofu/stacks/${stack}/imports.tf`, import.meta.url)
    ).text();
    const expectedTarget = parseExpression(`${target}[each.key]`);
    const adoption = parseConfig(source).blocks.find(
      (block) =>
        block.type === 'import' &&
        Bun.deepEquals(block.body.attributes.get('to'), expectedTarget)
    );
    const names = adoption?.body.attributes.get('for_each');
    const id = adoption?.body.attributes.get('id');
    if (!names || !id) throw new Error(`Missing variable import in ${stack}`);

    const files = sourceFiles(new Map());
    const github = { repo: 'example-repo' };
    const production = { github, suffix: 'production' };
    const imported = evaluate(names, { files, names: { var: production } });
    if (!Array.isArray(imported))
      throw new Error(`Invalid import set in ${stack}`);
    expect([...imported].sort()).toEqual([...variables].sort());
    for (const key of variables) {
      expect(
        evaluate(id, { files, names: { var: production, each: { key } } })
      ).toBe(`example-repo:production:${key}`);
    }
    if (stack === 'foundation') {
      expect(
        evaluate(names, {
          files,
          names: { var: { github, suffix: 'development' } },
        })
      ).toEqual([]);
    }
  }
);
