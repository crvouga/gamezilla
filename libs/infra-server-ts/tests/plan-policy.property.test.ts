import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ConftestRunner,
  PlanJson,
} from '@libs/infra-shared-ts/plan-policy';
import { evaluatePlanPolicy } from '@libs/infra-shared-ts/plan-policy';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const PKG = join(import.meta.dirname, '../../infra-shared-ts');
const POLICY = join(PKG, 'policy');

const CONFTEST = Bun.spawnSync(['mise', 'which', 'conftest'])
  .stdout.toString()
  .trim();

const conftest: ConftestRunner = ({ args, stdin }) => {
  const r = Bun.spawnSync([CONFTEST, ...args], {
    stdin: Buffer.from(stdin),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    status: r.exitCode,
    stdout: r.stdout.toString(),
    stderr: r.stderr.toString(),
  };
};

const DELETABLE: ReadonlySet<string> = new Set(
  [
    ...(
      readFileSync(join(POLICY, 'stateful.rego'), 'utf8').match(
        /deletable := \{([^}]*)\}/
      )?.[1] ?? ''
    ).matchAll(/"([a-z0-9_]+)"/g),
  ].map((m) => m[1] ?? '')
);

const PROTECTED: ReadonlySet<string> = new Set([
  'cloudflare_r2_bucket',
  'github_branch_default',
  'github_repository_ruleset',
  'github_issue_label',
  'github_repository_environment',
  'github_repository_environment_deployment_policy',
  'github_actions_repository_permissions',
  'github_workflow_repository_permissions',
  'github_repository_vulnerability_alerts',
  'github_repository_dependabot_security_updates',
  'github_repository',
  'grafana_cloud_stack',
  'grafana_folder',
  'grafana_dashboard',
  'grafana_rule_group',
  'grafana_folder',
  'grafana_dashboard',
  'grafana_rule_group',
  'grafana_oncall_integration',
  'grafana_synthetic_monitoring_installation',
  'infisical_identity',
  'infisical_identity_oidc_auth',
  'infisical_project_environment',
  'infisical_project_identity',
  'planetscale_postgres_branch',
  'planetscale_postgres_branch_role',
  'postgresql_extension',
  'random_password',
]);

const RETIRED: ReadonlySet<string> = new Set([
  'module.report_access.cloudflare_account_token.read',
  'module.report_access.cloudflare_account_token.write',
  'module.secrets.random_password.generated_value["POPULATION_CREDENTIAL_SECRET"]',
  'module.secrets.random_password.generated_value["EMQX_JWT_SECRET"]',
]);

const isRetired = (address: string): boolean => RETIRED.has(address);

const ACTIONS = [
  ['no-op'],
  ['create'],
  ['update'],
  ['read'],
  ['forget'],
  ['delete'],
  ['delete', 'create'],
  ['create', 'delete'],
] as const;

type Change = NonNullable<PlanJson['resource_changes']>[number];

const arbChange: fc.Arbitrary<Change> = fc.record({
  address: fc.oneof(
    fc.uuid().map((id) => `module.m.r.x["${id}"]`),
    fc.constantFrom(...RETIRED)
  ),
  mode: fc.constantFrom('managed' as const, 'data' as const),
  type: fc.constantFrom(
    ...DELETABLE,
    ...PROTECTED,
    'neon_project',
    'some_future_type'
  ),
  change: fc
    .constantFrom(...ACTIONS)
    .map((actions) => ({ actions: [...actions] })),
});

const deletes = (c: Change): boolean => c.change.actions.includes('delete');
const drops = (c: Change): boolean =>
  deletes(c) && !c.change.actions.includes('create');

function modelDenies(changes: readonly Change[], protection: string): boolean {
  const managed = changes.filter((c) => c.mode === 'managed');
  if (
    managed.some(
      (c) => deletes(c) && !DELETABLE.has(c.type) && !isRetired(c.address)
    )
  )
    return true;
  if (protection !== 'production') return false;
  return [...new Set(managed.map((c) => c.type))].some((type) => {
    const counted = managed.filter(
      (c) => c.type === type && !isRetired(c.address)
    );
    const removed = counted.filter(drops).length;
    return removed >= 2 && removed * 2 > counted.length;
  });
}

describe('policy/stateful.rego', () => {
  test('denies exactly what the model denies', () => {
    assertProperty(
      'plan policy matches model',
      fc.property(
        fc.array(arbChange, { maxLength: 8 }),
        fc.constantFrom('production', 'standard'),
        (changes, protection) => {
          const verdict = evaluatePlanPolicy(
            {
              resource_changes: changes,
              variables: { protection: { value: protection } },
            },
            POLICY,
            conftest
          );
          expect(!verdict.allowed).toBe(modelDenies(changes, protection));
        }
      )
    );
  }, 120_000);

  test('never allows deleting or replacing a protected type', () => {
    assertProperty(
      'protected types are never deleted',
      fc.property(
        fc.constantFrom(...PROTECTED, 'neon_project', 'some_future_type'),
        fc.constantFrom(['delete'], ['delete', 'create'], ['create', 'delete']),
        fc.constantFrom('production', 'standard'),
        (type, actions, protection) => {
          const verdict = evaluatePlanPolicy(
            {
              resource_changes: [
                {
                  address: `x.${type}.y`,
                  mode: 'managed',
                  type,
                  change: { actions },
                },
              ],
              variables: { protection: { value: protection } },
            },
            POLICY,
            conftest
          );
          expect(verdict.allowed).toBe(false);
        }
      )
    );
  }, 120_000);
});

describe('policy/stateful.rego: retirements', () => {
  test('the retired Neki databases may be deleted together in production', () => {
    const addresses = [
      'module.database.planetscale_neki_branch.production[0]',
      'module.database.planetscale_neki_branch.standard[0]',
      'module.database.planetscale_neki_role.migrate',
      'module.database.planetscale_neki_role.app',
      'module.database.planetscale_neki_role.obs_read',
    ];
    const verdict = evaluatePlanPolicy(
      {
        resource_changes: addresses.map((address) => ({
          address,
          mode: 'managed' as const,
          type: address.includes('_role.')
            ? 'planetscale_neki_role'
            : 'planetscale_neki_branch',
          change: { actions: ['delete'] },
        })),
        variables: { protection: { value: 'production' } },
      },
      POLICY,
      conftest
    );
    expect(verdict.allowed).toBe(true);
  });

  test('only the retired generated secrets may be deleted; every other one is kept', () => {
    const verdictFor = (name: string, protection: string) =>
      evaluatePlanPolicy(
        {
          resource_changes: [
            {
              address: `module.secrets.random_password.generated_value["${name}"]`,
              mode: 'managed',
              type: 'random_password',
              change: { actions: ['delete'] },
            },
          ],
          variables: { protection: { value: protection } },
        },
        POLICY,
        conftest
      );
    for (const protection of ['production', 'standard']) {
      expect(
        verdictFor('POPULATION_CREDENTIAL_SECRET', protection).allowed
      ).toBe(true);
      expect(verdictFor('EMQX_JWT_SECRET', protection).allowed).toBe(true);
      for (const name of ['AUTH_SECRET', 'SYNTHETIC_MONITOR_TOKEN'])
        expect(verdictFor(name, protection).allowed).toBe(false);
    }
  });
});

describe('policy/stateful.rego: classification', () => {
  test('every managed resource type in tofu/ is classified', () => {
    const declared = new Set<string>();
    for (const file of new Bun.Glob('tofu/**/*.tf').scanSync(PKG)) {
      const hcl = readFileSync(join(PKG, file), 'utf8');
      for (const m of hcl.matchAll(/^resource "([a-z0-9_]+)"/gm))
        declared.add(m[1] ?? '');
    }
    const unclassified = [...declared].filter(
      (t) => !DELETABLE.has(t) && !PROTECTED.has(t)
    );
    const both = [...declared].filter(
      (t) => DELETABLE.has(t) && PROTECTED.has(t)
    );
    expect({ unclassified, both }).toEqual({ unclassified: [], both: [] });
  });
});
