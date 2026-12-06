import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { legacyInfisicalStateArgs } from '@libs/infra-shared-ts/legacy-infisical-state';
import {
  stackDir,
  type Target,
  varFileArgs,
} from '@libs/infra-shared-ts/tofu-command';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { pinnedTool } from '../scripts/tofu-process';

const target: Target = { stack: 'foundation', env: 'prd' };

function writeLegacyState(stack: string): void {
  const resources = [
    {
      type: 'infisical_secret',
      name: 'managed',
      provider: 'provider["registry.opentofu.org/infisical/infisical"]',
      instances: ['FIRST', 'SECOND'].map((key) => ({ index_key: key })),
    },
    {
      type: 'terraform_data',
      name: 'version',
      provider: 'provider["terraform.io/builtin/terraform"]',
      instances: [{ index_key: 'FIRST' }],
    },
    {
      type: 'terraform_data',
      name: 'derived_names',
      provider: 'provider["terraform.io/builtin/terraform"]',
      instances: [{ attributes: { id: 'retained' } }],
    },
  ].map((resource) => ({
    mode: 'managed',
    module: 'module.secrets',
    ...resource,
  }));
  writeFileSync(
    join(stack, 'terraform.tfstate'),
    JSON.stringify({ version: 4, resources })
  );
}

test('OpenTofu forgets retired Infisical state and version markers without a provider', () => {
  const dir = mkdtempSync(join(tmpdir(), 'legacy-infisical-state-'));
  const paths = { tofuDir: dir, cacheDir: dir };
  const stack = stackDir(paths, target.stack);
  const tofu = (...args: string[]) =>
    Bun.spawnSync([...pinnedTool('tofu'), `-chdir=${stack}`, ...args], {
      env: { PATH: process.env['PATH'] },
    });
  try {
    mkdirSync(stack, { recursive: true });
    mkdirSync(join(dir, 'vars/envs'), { recursive: true });
    writeFileSync(join(dir, 'vars/global.tfvars.json'), '{}');
    writeFileSync(join(dir, 'vars/envs/prd.tfvars.json'), '{}');
    mkdirSync(join(stack, 'secrets'));
    writeFileSync(
      join(stack, 'main.tf'),
      'module "secrets" { source = "./secrets" }\n'
    );
    writeFileSync(
      join(stack, 'secrets/main.tf'),
      'resource "terraform_data" "derived_names" {}\n'
    );
    expect(tofu('init', '-no-color').exitCode).toBe(0);
    writeLegacyState(stack);
    expect(tofu('plan', '-no-color').exitCode).toBe(1);
    const previewArgs = legacyInfisicalStateArgs(paths, target, 'preview');
    const removeArgs = legacyInfisicalStateArgs(paths, target, 'apply');
    if (previewArgs === null || removeArgs === null)
      throw new Error('Missing foundation migration');
    const preview = () => tofu(...previewArgs.slice(1));
    expect(preview().stderr.toString()).toBe('');
    expect(preview().stdout.toString().trim().split('\n')).toEqual([
      'Would remove module.secrets.infisical_secret.managed["FIRST"]',
      'Would remove module.secrets.infisical_secret.managed["SECOND"]',
      'Would remove module.secrets.terraform_data.version["FIRST"]',
    ]);
    expect(tofu(...removeArgs.slice(1)).exitCode).toBe(0);
    expect(preview().exitCode).toBe(0);
    expect(preview().stdout.toString().trim()).toBe(
      'Would have removed nothing.'
    );
    expect(
      tofu('state', 'list', ...varFileArgs(paths, target)).stdout.toString()
    ).toBe('module.secrets.terraform_data.derived_names\n');
    const plan = tofu('plan', '-no-color', '-detailed-exitcode');
    expect(plan.stderr.toString()).toBe('');
    expect(plan.exitCode).toBe(0);
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
});
