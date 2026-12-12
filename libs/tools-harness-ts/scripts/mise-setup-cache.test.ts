import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { requireRecord } from './checked-json';
import { stepsIn } from './workflow-shape';

function expectPrToolCacheContract(
  restore: ReturnType<typeof stepsIn>[number] | undefined,
  install: ReturnType<typeof stepsIn>[number]
): void {
  const prTools = [
    'bun',
    'node',
    'gitleaks',
    'actionlint',
    'zizmor',
    'ast-grep',
  ];
  const prToolString = prTools.join(' ');
  expect(restore?.if).toContain(`'${prToolString}'`);
  expect(install.if).toContain(`'${prToolString}'`);
  expect(install.with?.['cache']).toContain(`'${prToolString}'`);
  for (const tool of prTools)
    expect(restore?.with?.['path']).toContain(
      `~/.local/share/mise/installs/${tool}`
    );
  const prWorkflow = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/verify-pr.yml'),
    'utf8'
  );
  expect(prWorkflow).toContain(`'${prToolString}'`);
}

// regression: mise-cache-stall-consumes-verification-budget
test('fresh runners install pinned tools without the stalled tool archive', () => {
  const setupRoot = requireRecord(
    Bun.YAML.parse(
      readFileSync(
        join(import.meta.dirname, '../../../.github/actions/setup/action.yml'),
        'utf8'
      )
    ),
    'setup action'
  );
  const setup = {
    steps: stepsIn(
      requireRecord(setupRoot['runs'], 'setup action runs'),
      'setup action'
    ),
  };
  const installs = setup.steps.filter((step) =>
    step.uses?.startsWith('jdx/mise-action@')
  );
  expect(installs).toHaveLength(1);
  const install = present(installs[0], 'installs[0]');
  expect(install.uses).toMatch(/^jdx\/mise-action@[a-f0-9]{40}$/);
  expect(install.if).toContain("steps.pr-tools.outputs.cache-hit != 'true'");
  expect(install['continue-on-error']).toBe(true);
  const fallback = setup.steps.find(
    (step) =>
      step.uses?.startsWith('actions/cache/restore@') &&
      step.if === "steps.mise.outcome == 'failure'"
  );
  expect(fallback?.with?.['fail-on-cache-miss']).toBe(true);
  expect(fallback?.with?.['path']).toBe('~/.local/share/mise');
  // regression: mise-cached-env-paths-unsupported
  const activate = setup.steps.find(
    (step) => step.name === 'Activate the restored toolchain'
  );
  expect(activate?.run).toContain(
    `mise env --json | jq -r '.PATH | split(":")[]' >> "$GITHUB_PATH"`
  );
  expect(activate?.run).not.toContain('mise env --paths');
  expect(install.with?.['install']).not.toBe(false);
  expect(install.with?.['install_args']).toBe(
    "${{ inputs.tools || '--include-lazy' }}"
  );
  expect(install.with?.['cache']).toContain("inputs.tools != ''");
  const restore = setup.steps.find(
    (step) => step.name === 'Restore PR tool binaries'
  );
  const save = setup.steps.find(
    (step) => step.name === 'Save PR tool binaries'
  );
  expect(save?.if).toContain("github.ref == 'refs/heads/main' &&");
  expect(restore?.with?.['path']).toBe(save?.with?.['path']);
  expect(restore?.with?.['key']).toContain("hashFiles('mise.toml')");
  expect(restore?.with?.['path']).not.toContain('opentofu');
  expectPrToolCacheContract(restore, install);
  expect(activate?.run).not.toContain('mise install $TOOLS');
});

test('one Nightly browser runner primes the shared PR tool archive on main', () => {
  const root = join(import.meta.dirname, '../../../.github');
  const nightly = requireRecord(
    Bun.YAML.parse(
      readFileSync(join(root, 'workflows/verify-nightly.yml'), 'utf8')
    ),
    'nightly'
  );
  const jobs = requireRecord(nightly['jobs'], 'nightly jobs');
  const browser = requireRecord(jobs['verify-nightly-browser'], 'browser');
  const tools = stepsIn(browser, 'browser').find(
    (step) => step.uses === './.github/actions/setup'
  )?.with?.['tools'];
  expect(tools).toContain("github.job == 'verify-nightly-browser'");
  expect(tools).toContain('strategy.job-index == 0');
  expect(tools).toContain("github.ref == 'refs/heads/main'");
  expect(tools).toContain(
    "'bun node gitleaks actionlint zizmor ast-grep' || 'bun node'"
  );
});
