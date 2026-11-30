// @io-wall-ok — offline OpenTofu contract against its built-in provider.
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import {
  hasRetirement,
  retiredAddresses,
  retirementDenials,
} from '@libs/infra-shared-ts/retirement';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

const RETIRED = `removed {
  from = module.views
  lifecycle {
    destroy = false
  }
}

moved {
  from = module.secrets.terraform_data.managed["KEPT"]
  to   = terraform_data.retired["KEPT"]
}

removed {
  from = terraform_data.retired
  lifecycle {
    destroy = false
  }
}
`;

// regression: archived-grafana-orphan-refresh
test('retirements plan without refresh and only forget, a single for_each instance included', () => {
  const cache = join(import.meta.dir, '../.cache');
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, 'retirement-'));
  const tofu = execFileSync('mise', ['which', 'tofu'], {
    encoding: 'utf8',
  }).trim();
  const run = (args: string[]) =>
    execFileSync(tofu, args, { cwd: dir, encoding: 'utf8' });
  const secrets = (names: string) =>
    `module "secrets" {\n  source = "./secrets"\n  names  = ${names}\n}\n`;
  try {
    for (const module of ['views', 'secrets']) mkdirSync(join(dir, module));
    writeFileSync(
      join(dir, 'views/main.tf'),
      'resource "terraform_data" "rules" { input = "alert rules" }\n'
    );
    writeFileSync(
      join(dir, 'secrets/main.tf'),
      'variable "names" { type = set(string) }\nresource "terraform_data" "managed" {\n  for_each = var.names\n  input    = each.key\n}\n'
    );
    writeFileSync(
      join(dir, 'main.tf'),
      `module "views" {\n  source = "./views"\n}\n${secrets('["KEPT", "LIVE"]')}`
    );
    run(['init', '-input=false']);
    run(['apply', '-auto-approve', '-input=false']);

    writeFileSync(join(dir, 'main.tf'), secrets('["LIVE"]'));
    writeFileSync(join(dir, 'retired-views.tf'), RETIRED);
    const addresses = retiredAddresses([RETIRED]);
    expect(addresses).toEqual([
      'module.views',
      'module.secrets.terraform_data.managed["KEPT"]',
      'terraform_data.retired',
    ]);
    run([
      'plan',
      '-input=false',
      '-refresh=false',
      '-out=retire.plan',
      ...addresses.map((address) => `-target=${address}`),
    ]);
    const plan = JSON.parse(run(['show', '-json', 'retire.plan'])) as PlanJson;
    expect(
      (plan.resource_changes ?? []).map((resource) => [
        resource.address,
        resource.change.actions,
      ])
    ).toEqual([
      ['terraform_data.retired["KEPT"]', ['forget']],
      ['module.views.terraform_data.rules', ['forget']],
    ]);
    expect(hasRetirement(plan)).toBe(true);
    expect(retirementDenials(plan)).toEqual([]);
    run(['apply', '-input=false', 'retire.plan']);
    expect(run(['state', 'list']).trim().split('\n')).toEqual([
      'module.secrets.terraform_data.managed["LIVE"]',
    ]);
  } finally {
    removeTree(dir);
  }
});

test('a retirement refuses anything but forgetting or deleting', () => {
  const change = (address: string, actions: string[]) => ({
    address,
    mode: 'managed' as const,
    type: 'terraform_data',
    change: { actions },
  });
  const plan: PlanJson = {
    resource_changes: [
      change('a', ['forget']),
      change('b', ['delete']),
      change('c', ['no-op']),
      change('d', ['update']),
      change('e', ['delete', 'create']),
    ],
  };
  expect(retirementDenials(plan)).toEqual([
    'd: a retirement only forgets or deletes (update)',
    'e: a retirement only forgets or deletes (delete, create)',
  ]);
  expect(hasRetirement({ resource_changes: [change('c', ['no-op'])] })).toBe(
    false
  );
});
