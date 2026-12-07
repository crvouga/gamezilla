import { expect, test } from 'bun:test';
import { evaluate } from '@libs/infra-shared-ts/hcl-eval';
import { parseConfig } from '@libs/infra-shared-ts/hcl-parse';
import { sourceFiles } from '@libs/infra-shared-ts/infra-source';
import { present } from '@pkgs/assert-root-shared-ts/present';

test('the production PlanetScale branch preloads pg_stat_statements', async () => {
  const source = await Bun.file(
    new URL('../tofu/modules/database/main.tf', import.meta.url)
  ).text();
  const branch = parseConfig(source).blocks.find(
    (block) =>
      block.type === 'resource' &&
      block.labels[0] === 'planetscale_postgres_branch' &&
      block.labels[1] === 'production'
  );
  const parameters = present(
    branch?.body.attributes.get('parameters'),
    'production PlanetScale parameters'
  );
  expect(
    evaluate(parameters, { names: {}, files: sourceFiles(new Map()) })
  ).toEqual({ pgconf: { shared_preload_libraries: 'pg_stat_statements' } });
});
