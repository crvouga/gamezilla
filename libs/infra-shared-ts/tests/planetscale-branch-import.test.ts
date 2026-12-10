import { expect, test } from 'bun:test';
import { evaluate } from '@libs/infra-shared-ts/hcl-eval';
import { parseConfig, parseExpression } from '@libs/infra-shared-ts/hcl-parse';
import { sourceFiles } from '@libs/infra-shared-ts/infra-source';

const foundation = (file: string) =>
  Bun.file(
    new URL(`../tofu/stacks/foundation/${file}`, import.meta.url)
  ).text();

test('foundation adopts the live production branch under the database name it configures', async () => {
  const imports = parseConfig(await foundation('imports.tf'));
  const adoption = imports.blocks.find(
    (block) =>
      block.type === 'import' &&
      Bun.deepEquals(
        block.body.attributes.get('to'),
        parseExpression(
          'module.database.planetscale_postgres_branch.production[0]'
        )
      )
  );
  const keys = adoption?.body.attributes.get('for_each');
  const id = adoption?.body.attributes.get('id');
  if (!keys || !id) throw new Error('Missing production branch import');

  const database = parseConfig(await foundation('main.tf')).blocks.find(
    (block) => block.type === 'module' && block.labels[0] === 'database'
  );
  expect(database?.body.attributes.get('database_name')).toEqual(
    parseExpression('module.names.database')
  );

  const files = sourceFiles(new Map());
  const module = { names: { database: 'example-production' } };
  const planetscale = { organization: 'example-org' };
  const production = { planetscale, protection: 'production' };
  const imported = evaluate(keys, {
    files,
    names: { var: production, module },
  });
  expect(imported).toEqual(['example-production']);
  const importId = evaluate(id, {
    files,
    names: { var: production, module, each: { value: 'example-production' } },
  });
  expect(JSON.parse(String(importId))).toEqual({
    organization: 'example-org',
    database: 'example-production',
    id: 'main',
  });
  expect(
    evaluate(keys, {
      files,
      names: { var: { planetscale, protection: 'standard' }, module },
    })
  ).toEqual([]);
});
