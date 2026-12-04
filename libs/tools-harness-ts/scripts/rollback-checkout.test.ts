import { expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { optionalOf, requireRecord, requireString } from './checked-json';
import { stepsIn } from './workflow-shape';

const ROOT = join(import.meta.dirname, '../../..');

test.each(['rollback', 'promote', 'recover'])(
  'the sparse %s checkout runs in Node without installed workspace dependencies',
  (script) => {
    const jobs = requireRecord(
      requireRecord(
        Bun.YAML.parse(
          readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
        ),
        'deploy workflow'
      )['jobs'],
      'deploy workflow jobs'
    );
    const checkout = stepsIn(jobs['deploy-rollback'], 'deploy-rollback').find(
      (step) => step.uses?.startsWith('actions/checkout@')
    );
    const sparse = optionalOf(checkout?.with?.['sparse-checkout'], (value) =>
      requireString(value, 'sparse-checkout')
    );
    expect(sparse).toBeDefined();
    const cache = join(ROOT, '.cache');
    mkdirSync(cache, { recursive: true });
    const fixture = mkdtempSync(join(cache, 'rollback-checkout-'));
    try {
      for (const path of sparse?.trim().split(/\s+/) ?? []) {
        const target = join(fixture, path);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(ROOT, path), target);
      }
      const result = Bun.spawnSync(
        [
          'node',
          '--permission',
          `--allow-fs-read=${fixture}`,
          join(fixture, `libs/infra-server-ts/scripts/${script}.ts`),
        ],
        {
          cwd: fixture,
          env: { ...process.env, GITHUB_ACTIONS: 'false' },
          stdout: 'pipe',
          stderr: 'pipe',
        }
      );
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toContain('Release workflow on main');
    } finally {
      removeTree(fixture, { whenLocked: 'leave' });
    }
  }
);
