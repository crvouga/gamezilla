import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLOBAL } from '@libs/infra-shared-ts/global';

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
const AWS_CI = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/modules/aws-ci-identity/main.tf'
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
  test('uses the PlanetScale region slug for AWS us-east-1', () => {
    expect(GLOBAL.planetscale.region).toBe('us-east');
  });

  // regression: health-branch-aws-oidc-read-role — a workflow_dispatch on
  // refs/heads/fix-deploy-ci-aws-role-arn was rejected by AWS STS because the
  // only role trusted main, while broadening that deploy role would let a
  // feature branch mutate the account.
  test('branch health checks use a separate read-only AWS role', () => {
    const awsCi = readFileSync(AWS_CI, 'utf8');
    const bootstrap = readFileSync(BOOTSTRAP, 'utf8');
    const health = readFileSync(HEALTH_WORKFLOW, 'utf8');

    expect(awsCi).toContain('"${var.github_subject_prefix}:ref:refs/heads/*"');
    expect(awsCi).toContain('resource "aws_iam_role_policy" "health"');
    expect(awsCi).not.toMatch(
      /resource "aws_iam_role_policy" "health"[\s\S]*?Action = \[[\s\S]*?"(?:iot|lambda|logs|acm|iam):(Create|Delete|Update|Put|Tag|Untag|Attach|Detach|Add|Remove|Request)/
    );
    expect(bootstrap).toContain(
      'AWS_HEALTH_ROLE_ARN = module.aws_ci.health_role_arn'
    );
    expect(health).toContain('AWS_ROLE_ARN: ${{ vars.AWS_HEALTH_ROLE_ARN }}');
  });
});

test('bootstrap declares all CI coordinates as GitHub Actions variables', () => {
  const bootstrap = readFileSync(BOOTSTRAP, 'utf8');
  for (const name of [
    'SECRETS_IDENTITY_ID',
    'SECRETS_PROJECT_ID',
    'AWS_ROLE_ARN',
    'AWS_HEALTH_ROLE_ARN',
  ])
    expect(bootstrap).toContain(`${name} `);
});
