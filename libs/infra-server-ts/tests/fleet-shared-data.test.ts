import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluate } from '@libs/infra-shared-ts/hcl-eval';
import { parseConfig, parseExpression } from '@libs/infra-shared-ts/hcl-parse';
import { exprRefs } from '@libs/infra-shared-ts/hcl-refs';
import { sourceFiles } from '@libs/infra-shared-ts/infra-source';

const LIVE_ADDRESSES = [
  'cloudflare_r2_bucket.shared_data',
  'cloudflare_account_token.shared_data',
  'github_actions_environment_variable.shared_data["SHARED_DATA_BUCKET"]',
  'github_actions_environment_variable.shared_data["SHARED_DATA_ENDPOINT"]',
  'github_actions_environment_variable.shared_data["SHARED_DATA_REGION"]',
  'github_actions_environment_secret.shared_data["SHARED_DATA_ACCESS_KEY_ID"]',
  'github_actions_environment_secret.shared_data["SHARED_DATA_SECRET_ACCESS_KEY"]',
];

const fleet = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/fleet'
);
const blocks = readdirSync(fleet)
  .filter((name) => name.endsWith('.tf'))
  .flatMap(
    (name) => parseConfig(readFileSync(join(fleet, name), 'utf8')).blocks
  );

test('fleet never retires a resource it also manages (regression: fleet-shared-data-retirement-conflict)', () => {
  const managed = new Set(
    blocks
      .filter((block) => block.type === 'resource')
      .map((block) => block.labels.join('.'))
  );
  for (const block of blocks.filter((entry) => entry.type === 'removed')) {
    const from = block.body.attributes.get('from');
    expect(from).toBeDefined();
    if (from === undefined) throw new Error('Missing retirement address');
    for (const ref of exprRefs(from)) {
      expect(managed.has([ref.root, ...ref.path].join('.'))).toBe(false);
    }
  }
});

test('fleet manages every existing shared-data address without deleting it (regression: fleet-branch-shared-data-deletion)', () => {
  for (const address of LIVE_ADDRESSES) {
    const resource = address.split('[')[0];
    const block = blocks.find(
      (entry) =>
        entry.type === 'resource' && entry.labels.join('.') === resource
    );
    expect(block, address).toBeDefined();
    if (address.includes('[')) {
      expect(block?.body.attributes.has('for_each'), address).toBe(true);
    }
  }
  const bucket = blocks.find(
    (entry) =>
      entry.type === 'resource' && entry.labels.join('.') === LIVE_ADDRESSES[0]
  );
  const lifecycle = bucket?.body.blocks.find(
    (entry) => entry.type === 'lifecycle'
  );
  expect(lifecycle?.body.attributes.get('prevent_destroy')).toEqual({
    kind: 'literal',
    value: true,
  });
});

test('fleet secret for_each marks the token null check nonsensitive', () => {
  const secret = blocks.find(
    (entry) =>
      entry.type === 'resource' &&
      entry.labels.join('.') === 'github_actions_environment_secret.shared_data'
  );
  expect(secret?.body.attributes.get('for_each')).toEqual({
    kind: 'conditional',
    test: {
      kind: 'call',
      name: 'nonsensitive',
      args: [
        {
          kind: 'binary',
          op: '!=',
          left: {
            kind: 'attr',
            name: 'value',
            target: {
              kind: 'attr',
              name: 'shared_data',
              target: { kind: 'name', name: 'cloudflare_account_token' },
            },
          },
          right: { kind: 'literal', value: null },
        },
      ],
    },
    then: {
      kind: 'attr',
      name: 'shared_data_secret_keys',
      target: { kind: 'name', name: 'local' },
    },
    otherwise: {
      kind: 'call',
      name: 'toset',
      args: [{ kind: 'tuple', items: [] }],
    },
  });
});

test('fleet adopts the retained R2 bucket when enabled (regression: fleet-shared-data-forgotten-adoption)', () => {
  const bucketImport = blocks.find(
    (block) =>
      block.type === 'import' &&
      Bun.deepEquals(
        block.body.attributes.get('to'),
        parseExpression('cloudflare_r2_bucket.shared_data')
      )
  );
  const selection = bucketImport?.body.attributes.get('for_each');
  const id = bucketImport?.body.attributes.get('id');
  if (selection === undefined || id === undefined) {
    throw new Error('Missing shared R2 bucket import');
  }
  const environment = (shared_data: boolean) => ({
    names: {
      var: {
        global_imports: { shared_data },
        shared_data: { account_id: 'account', bucket: 'shared' },
      },
      each: { value: 'shared' },
    },
    files: sourceFiles(new Map()),
  });
  expect(evaluate(selection, environment(true))).toEqual(['shared']);
  expect(evaluate(id, environment(true))).toBe('account/shared/default');
  expect(evaluate(selection, environment(false))).toEqual([]);
});

test('fleet imports existing shared-data variables into their managed addresses', () => {
  const expectedTarget = parseExpression(
    'github_actions_environment_variable.shared_data[each.key]'
  );
  const imports = blocks.filter(
    (block) =>
      block.type === 'import' &&
      Bun.deepEquals(block.body.attributes.get('to'), expectedTarget)
  );
  expect(imports).toHaveLength(1);
  const [adoption] = imports;
  const selection = adoption?.body.attributes.get('for_each');
  const target = adoption?.body.attributes.get('to');
  const id = adoption?.body.attributes.get('id');
  if (selection === undefined || target === undefined || id === undefined) {
    throw new Error('Missing shared-data variable import');
  }

  const existing = 'SHARED_DATA_REGION';
  const env = {
    names: {
      data: {
        github_actions_environment_variables: {
          shared_data: {
            variables: [{ name: 'UNRELATED' }, { name: existing }],
          },
        },
      },
      each: { key: existing },
      github_actions_environment_variable: {
        shared_data: { [existing]: 'managed variable' },
      },
      local: {
        shared_data_environment: 'production',
        shared_data_var_names: ['SHARED_DATA_BUCKET', existing],
      },
      var: { github: { repo: 'example' } },
    },
    files: sourceFiles(new Map()),
  };
  expect(evaluate(selection, env)).toEqual([existing]);
  expect(evaluate(target, env)).toBe('managed variable');
  expect(evaluate(id, env)).toBe('example:production:SHARED_DATA_REGION');
});
