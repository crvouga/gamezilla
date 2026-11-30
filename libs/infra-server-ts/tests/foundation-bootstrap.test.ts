import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import { repositoryPolicyRetirementDenials } from '@libs/infra-shared-ts/repository-policy';
import {
  movedSources,
  RETIREMENT_FILE,
  retiredAddresses,
} from '@libs/infra-shared-ts/retirement';

const FOUNDATION = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/foundation/terraform.tf'
);
const DATABASE = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/modules/database/main.tf'
);
const IMPORTS = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/foundation/imports.tf'
);
const RETIRED_AWS = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/bootstrap/retired-aws.tf'
);
const BOOTSTRAP = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/bootstrap/main.tf'
);
const HEALTH_WORKFLOW = join(
  import.meta.dirname,
  '../../../.github/workflows/health.yml'
);
const RETIRED_GRAFANA = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/foundation/retired-grafana.tf'
);
const SECRETS = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/foundation/secrets.json'
);
const FOUNDATION_MAIN = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/foundation/main.tf'
);

describe('foundation bootstrap', () => {
  // regression: foundation-provider-bootstrap-cycle
  test('a first plan never connects through the Postgres role it is creating', () => {
    const foundation = readFileSync(FOUNDATION, 'utf8');
    const database = readFileSync(DATABASE, 'utf8');

    expect(foundation).not.toContain('provider "postgresql"');
    expect(foundation).not.toContain('cyrilgdn/postgresql');
    expect(database).not.toContain('postgresql_extension');
    expect(database).not.toContain('output "connection"');
  });

  // regression: neki-role-drop-blocks-postgres
  test('postgres is a new database and the Neki addresses are forgotten', () => {
    const main = readFileSync(FOUNDATION_MAIN, 'utf8');
    const imports = readFileSync(IMPORTS, 'utf8');
    const addresses = [
      'module.database.planetscale_neki_branch.production',
      'module.database.planetscale_neki_branch.standard',
      'module.database.planetscale_neki_role.migrate',
      'module.database.planetscale_neki_role.app',
      'module.database.planetscale_neki_role.obs_read',
    ];

    expect(main).toContain(
      'database_name   = "${var.project}-${var.suffix}-pg"'
    );
    const forgotten = imports
      .split('removed {')
      .slice(1)
      .filter((block) => block.includes('planetscale_neki_'));
    expect(forgotten).toHaveLength(addresses.length);
    for (const address of addresses) {
      const block = forgotten.find((entry) =>
        entry.includes(`from = ${address}\n`)
      );
      expect(block).toBeDefined();
      expect(block).toContain('destroy = false');
      expect(block).not.toContain('[');
    }
  });

  test('Grafana objects are forgotten, and the secrets the Worker still reads keep their values', () => {
    const retired = readFileSync(RETIRED_GRAFANA, 'utf8');
    const main = readFileSync(FOUNDATION_MAIN, 'utf8');
    const derived = (
      JSON.parse(readFileSync(SECRETS, 'utf8')) as { derived: string[] }
    ).derived;

    expect(main).not.toContain('module.observability');
    const removed = retired.split('removed {').slice(1);
    expect(removed.length).toBeGreaterThan(0);
    for (const block of removed) expect(block).toContain('destroy = false');
    const moved = [
      ...retired.matchAll(
        /from = module\.secrets\.infisical_secret\.managed\["([A-Z_]+)"\]\n\s*to\s*= infisical_secret\.retired_grafana\["\1"\]/g
      ),
    ].map((match) => match[1]);
    expect(moved).toContain('OBSERVABILITY_COLLECTOR_TOKEN');
    for (const name of moved) {
      expect(derived).not.toContain(name);
      expect(retired).toContain(
        `from = module.secrets.terraform_data.version["${name}"]`
      );
    }
    expect(retired).toContain('from = infisical_secret.retired_grafana\n');
  });

  // regression: neki-aws-region-name-is-not-region-slug
  test('uses the PlanetScale region slug, not the cloud region name', () => {
    expect(GLOBAL.planetscale.region).toBe('us-east');
  });

  test('bootstrap forgets the AWS CI identity without an AWS login', () => {
    const retired = readFileSync(RETIRED_AWS, 'utf8');
    const bootstrap = readFileSync(BOOTSTRAP, 'utf8');
    const health = readFileSync(HEALTH_WORKFLOW, 'utf8');

    expect(retired).toMatch(
      /removed \{\s*from = module\.aws_ci\s*lifecycle \{\s*destroy = false\s*\}\s*\}/
    );
    // Placeholder credentials: a forget calls no AWS API.
    expect(retired).toContain('skip_credentials_validation = true');
    expect(retired).toContain('skip_requesting_account_id  = true');
    for (const name of [
      'AWS_ROLE_ARN',
      'AWS_HEALTH_ROLE_ARN',
      'INFRA_PLAN_ON_PULL_REQUEST',
    ])
      expect(bootstrap).not.toContain(name);
    // tofu.ts applies exactly these, without refresh, before the plan.
    expect(retiredAddresses([retired])).toEqual(['module.aws_ci']);
    expect(bootstrap).not.toContain('aws-ci-identity');
    expect(health).not.toContain('AWS_');
  });
});

// regression: repository-policy-retirement-pulls-infisical
test("bootstrap's retirements stay inside the Repository policy job's GitHub-only graph", () => {
  const dir = dirname(RETIRED_AWS);
  const sources = readdirSync(dir)
    .filter((file) => RETIREMENT_FILE.test(file))
    .map((file) => readFileSync(join(dir, file), 'utf8'));
  expect(sources.length).toBeGreaterThan(0);
  expect(repositoryPolicyRetirementDenials(movedSources(sources))).toEqual([]);
});

test('bootstrap declares all CI coordinates as GitHub Actions variables', () => {
  const bootstrap = readFileSync(BOOTSTRAP, 'utf8');
  for (const name of ['SECRETS_IDENTITY_ID', 'SECRETS_PROJECT_ID'])
    expect(bootstrap).toContain(`${name} `);
});
