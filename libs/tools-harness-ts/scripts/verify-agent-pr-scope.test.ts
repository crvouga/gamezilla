import { expect, test } from 'bun:test';
import {
  AGENT_RESTRICTED_PATHS,
  ALLOW_GOVERNANCE_LABEL,
  agentPrSizeAdvisory,
  agentScopeViolations,
  DEFAULT_PR_SIZE_BUDGET,
  parseLabelList,
} from './verify-agent-pr-scope';

test('human authors can modify governance paths even with agent-generated label', () => {
  expect(
    agentScopeViolations({
      actor: 'crvouga',
      labels: ['agent-generated'],
      changedPaths: ['.github/workflows/verify-pr.yml', 'bun.lock'],
    })
  ).toEqual([]);
});

test('bot actors modifying restricted paths fail without bypass label', () => {
  const violations = agentScopeViolations({
    actor: 'copilot-swe-agent[bot]',
    labels: ['automation'],
    changedPaths: [
      'libs/some-feature/src/index.ts',
      'libs/tools-harness-ts/scripts/p10-rules.ts',
      'oxlint.config.mts',
    ],
  });
  expect(violations).toHaveLength(1);
  expect(violations[0]).toContain(ALLOW_GOVERNANCE_LABEL);
  expect(violations[0]).toContain('oxlint.config.mts');
  expect(violations[0]).toContain('libs/tools-harness-ts/scripts/p10-rules.ts');
});

test('agent-labeled PRs respect bypass label and allow product edits', () => {
  expect(
    agentScopeViolations({
      actor: 'contributor',
      labels: ['agentic-workflow'],
      changedPaths: [
        'libs/chess-client-ts/src/board.ts',
        'specs/runtime/settings.feature',
      ],
    })
  ).toEqual([]);
  expect(
    agentScopeViolations({
      actor: 'github-actions[bot]',
      labels: [ALLOW_GOVERNANCE_LABEL],
      changedPaths: [...AGENT_RESTRICTED_PATHS],
    })
  ).toEqual([]);
});

test('protects Tier 1 workflows, secrets, linters, factory harness, and terraform', () => {
  const restricted = [
    '.gitguardian.yaml',
    '.github/workflows/deploy.yml',
    'bun.lock',
    'libs/infra-shared-ts/tofu/main.tf',
    'libs/secrets-server-ts/src/secrets-run.ts',
    'libs/tools-harness-ts/factory/config.json',
    'pkgs/secret-store-shared-ts/src/store.ts',
  ];
  const violations = agentScopeViolations({
    actor: 'github-actions[bot]',
    labels: ['agent-generated'],
    changedPaths: restricted,
  });
  expect(violations).toHaveLength(1);
  for (const path of restricted) expect(violations[0]).toContain(path);
});

test('allows Tier 2 review-protected paths through verify:end for independent cross-vendor review in factory-scope', () => {
  const tier2 = [
    'apps/product-ts/wrangler.toml',
    'libs/auth-server-ts/src/session.ts',
    'libs/billing-server-ts/src/checkout.ts',
    'libs/observability-server-ts/src/slo-alerts.ts',
    'libs/permissions-server-ts/src/policy.ts',
    'package.json',
    'pkgs/auth-inhouse-server-ts/src/token.ts',
    'pkgs/billing-stripe-server-ts/src/webhook.ts',
    'pkgs/openslo-shared-ts/src/parse.ts',
    'pkgs/permissions-shared-ts/src/rules.ts',
    'specs/runtime/request-success.openslo.yaml',
  ];
  expect(
    agentScopeViolations({
      actor: 'github-actions[bot]',
      labels: ['agent-generated'],
      changedPaths: tier2,
    })
  ).toEqual([]);
});

test('parseLabelList accepts JSON arrays and comma-separated labels', () => {
  expect(parseLabelList('["a","b"]')).toEqual(['a', 'b']);
  expect(parseLabelList('a, b')).toEqual(['a', 'b']);
  expect(parseLabelList(undefined)).toEqual([]);
});

test('agentPrSizeAdvisory stays silent inside budget and flags oversized file or line counts', () => {
  expect(
    agentPrSizeAdvisory({
      changedFiles: DEFAULT_PR_SIZE_BUDGET.maxFiles,
      additions: 1_000,
      deletions: 500,
    })
  ).toEqual([]);

  const manyFiles = agentPrSizeAdvisory({
    changedFiles: DEFAULT_PR_SIZE_BUDGET.maxFiles + 1,
    additions: 100,
    deletions: 50,
  });
  expect(manyFiles).toHaveLength(1);
  expect(manyFiles[0]).toContain('41 files');

  const manyLines = agentPrSizeAdvisory({
    changedFiles: 5,
    additions: 1_200,
    deletions: 400,
  });
  expect(manyLines).toHaveLength(1);
  expect(manyLines[0]).toContain('1600 lines');
});
