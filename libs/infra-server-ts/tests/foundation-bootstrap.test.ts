import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import { repositoryPolicyRetirementDenials } from '@libs/infra-shared-ts/repository-policy';
import {
  movedSources,
  RETIREMENT_FILE,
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
const BOOTSTRAP = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/bootstrap/main.tf'
);
const HEALTH_WORKFLOW = join(
  import.meta.dirname,
  '../../../.github/workflows/health.yml'
);
const OBSERVABILITY_VIEWS = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/modules/observability-views/main.tf'
);
const OBSERVABILITY_ALERTS = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/modules/observability-views/alerts.tf'
);
const OBSERVABILITY_WIRING = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks/foundation/observability-views.tf'
);
const OBSERVABILITY = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/modules/observability/main.tf'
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

  // regression: grafana-views-read-before-token
  test('the first foundation plan does not read Grafana with the token it is creating', () => {
    const views = readFileSync(OBSERVABILITY_VIEWS, 'utf8');
    const alerts = readFileSync(OBSERVABILITY_ALERTS, 'utf8');
    const wiring = readFileSync(OBSERVABILITY_WIRING, 'utf8');

    expect(views).not.toContain('data "grafana_data_source"');
    expect(alerts).not.toContain('data.grafana_data_source');
    expect(views).toContain('metrics_uid = "grafanacloud-prom"');
    expect(views).toContain('logs_uid    = "grafanacloud-logs"');
    expect(wiring).toContain(
      'grafana_cloud_stack_service_account_token.views[0].key'
    );
    expect(wiring).not.toContain('data "grafana_data_source"');
  });

  // regression: grafana-archived-instance-health
  // regression: grafana-quota-bootstrap-gate-count
  test('dashboards are created only while the Grafana instance is active', () => {
    const module = readFileSync(OBSERVABILITY, 'utf8');
    const wiring = readFileSync(OBSERVABILITY_WIRING, 'utf8');

    expect(module).toContain(
      'value = data.grafana_cloud_stack.this.status == "active"'
    );
    for (const declaration of [
      'resource "grafana_cloud_stack_service_account" "views"',
      'resource "grafana_cloud_stack_service_account_token" "views"',
      'module "observability_views"',
    ]) {
      const block = wiring.split(`${declaration} {`)[1]?.split('\n}')[0];
      expect(block).toMatch(
        /count\s*=\s*module\.observability\.grafana_instance_ready \? 1 : 0/
      );
    }
    expect(wiring).toContain('"instance-not-active"');
    expect(wiring).not.toContain('data "grafana_data_source"');
  });

  // regression: archived-grafana-orphan-refresh
  test('archived views and credentials are retained instead of deleted', () => {
    const files = [
      OBSERVABILITY_VIEWS,
      OBSERVABILITY_ALERTS,
      OBSERVABILITY_WIRING,
    ];
    let resources = 0;
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const blocks = source.split(/resource "grafana[^\n]+\{\n/).slice(1);
      for (const block of blocks) {
        // Comments may explain the block, and the lifecycle may ignore
        // more, but it opens the resource and keeps it when destroyed.
        expect(block).toMatch(
          /^(?:\s*#[^\n]*\n)*\s*lifecycle\s*\{[^}]*\bdestroy\s*=\s*false\b[^}]*\}/
        );
        resources += 1;
      }
    }
    expect(resources).toBe(5);
  });

  // regression: neki-aws-region-name-is-not-region-slug
  test('uses the PlanetScale region slug, not the cloud region name', () => {
    expect(GLOBAL.planetscale.region).toBe('us-east');
  });

  test('no stack declares AWS', () => {
    const stacks = join(dirname(BOOTSTRAP), '..');
    for (const stack of readdirSync(stacks))
      for (const file of readdirSync(join(stacks, stack)).filter((name) =>
        /\.tf$|\.lock\.hcl$/.test(name)
      ))
        expect(readFileSync(join(stacks, stack, file), 'utf8')).not.toMatch(
          /hashicorp\/aws|module\.aws_ci|aws-ci-identity/
        );
    expect(readFileSync(HEALTH_WORKFLOW, 'utf8')).not.toContain('AWS_');
  });
});

// regression: repository-policy-retirement-pulls-infisical
test("bootstrap's retirements stay inside the Repository policy job's GitHub-only graph", () => {
  const dir = dirname(BOOTSTRAP);
  const sources = readdirSync(dir)
    .filter((file) => RETIREMENT_FILE.test(file))
    .map((file) => readFileSync(join(dir, file), 'utf8'));
  expect(repositoryPolicyRetirementDenials(movedSources(sources))).toEqual([]);
});

test('bootstrap declares all CI coordinates as GitHub Actions variables', () => {
  const bootstrap = readFileSync(BOOTSTRAP, 'utf8');
  for (const name of ['SECRETS_IDENTITY_ID', 'SECRETS_PROJECT_ID'])
    expect(bootstrap).toContain(`${name} `);
});

// regression: grafana-adoption-conditional-tuple-types
test('Grafana adoption reads looked-up lists through try(), never a conditional', () => {
  const stacks = join(dirname(BOOTSTRAP), '..');
  for (const stack of readdirSync(stacks)) {
    const file = join(stacks, stack, 'grafana-adoption.tf');
    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    // `cond ? jsondecode(...) : []` fails to plan: a decoded tuple of N
    // elements and an empty tuple are different types.
    expect(source).not.toMatch(/\?\s*jsondecode\(/);
  }
});
