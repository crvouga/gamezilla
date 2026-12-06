import { expect, test } from 'bun:test';
import { evaluate } from '@libs/infra-shared-ts/hcl-eval';
import { parseConfig, parseExpression } from '@libs/infra-shared-ts/hcl-parse';
import { sourceFiles } from '@libs/infra-shared-ts/infra-source';
import manifest from '../tofu/stacks/foundation/secrets.json';

test('foundation imports its existing production variables', async () => {
  const source = await Bun.file(
    new URL('../tofu/stacks/foundation/imports.tf', import.meta.url)
  ).text();
  const expectedTarget = parseExpression(
    'module.secrets.github_actions_environment_variable.managed[each.key]'
  );
  const adoption = parseConfig(source).blocks.find(
    (block) =>
      block.type === 'import' &&
      Bun.deepEquals(block.body.attributes.get('to'), expectedTarget)
  );
  const names = adoption?.body.attributes.get('for_each');
  const id = adoption?.body.attributes.get('id');
  if (!names || !id) throw new Error('Missing foundation variable import');

  const files = sourceFiles(new Map());
  const github = { repo: 'example-repo' };
  const production = { github, suffix: 'production' };
  const imported = evaluate(names, { files, names: { var: production } });
  if (!Array.isArray(imported))
    throw new Error('Invalid foundation import set');
  const variables = manifest.derived_variables;
  expect([...imported].sort()).toEqual([...variables].sort());
  for (const key of variables) {
    expect(
      evaluate(id, { files, names: { var: production, each: { key } } })
    ).toBe(`example-repo:production:${key}`);
  }
  expect(
    evaluate(names, {
      files,
      names: { var: { github, suffix: 'development' } },
    })
  ).toEqual([]);
});
