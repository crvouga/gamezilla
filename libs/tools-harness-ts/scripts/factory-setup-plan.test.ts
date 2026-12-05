import { expect, test } from 'bun:test';
import {
  buildPatGuide,
  detectBillingMode,
  evaluateProviderStatuses,
  evaluateReadiness,
  FACTORY_SETUP_CONFIG,
  formatPatGuide,
  formatProviderStatusReport,
  formatReadinessReport,
  parseSetupArgs,
  setWorkflowBillingMode,
} from './factory-setup-plan';

test('parseSetupArgs supports --check, --repo, and rejects invalid arguments', () => {
  expect(parseSetupArgs([])).toEqual({ checkOnly: false });
  expect(parseSetupArgs(['--check'])).toEqual({ checkOnly: true });
  expect(parseSetupArgs(['--check', '--repo', 'octo/example-repo'])).toEqual({
    checkOnly: true,
    repoOverride: 'octo/example-repo',
  });
  expect(() => parseSetupArgs(['--repo', 'not-valid'])).toThrow();
  expect(() => parseSetupArgs(['--unknown'])).toThrow();
});

test('billing mode detection and switching toggles copilot-requests cleanly', () => {
  const seatMd = 'permissions:\n  contents: read\n  copilot-requests: none\n';
  expect(detectBillingMode(seatMd)).toBe('seat');
  const orgMd = setWorkflowBillingMode(seatMd, 'org');
  expect(detectBillingMode(orgMd)).toBe('org');
  expect(orgMd).toContain('copilot-requests: write');
  expect(setWorkflowBillingMode(orgMd, 'seat')).toBe(seatMd);
});

test('evaluateReadiness reports missing and satisfied prerequisites accurately', () => {
  const missing = evaluateReadiness({
    repo: 'octo/repo',
    ownerType: 'User',
    actionsCanApprovePrs: false,
    allowAutoMerge: false,
    hasAgentGeneratedLabel: false,
    configuredSecrets: new Set(),
    billingMode: 'seat',
  });
  expect(missing.every((item) => !item.ok)).toBe(true);
  const report = formatReadinessReport('octo/repo', missing);
  expect(report).toContain('[missing] Actions PR creation & approval');
  expect(report).toContain(FACTORY_SETUP_CONFIG.requiredSeatSecret);
  expect(report).toContain(FACTORY_SETUP_CONFIG.recommendedCiSecret);

  const ready = evaluateReadiness({
    repo: 'octo/repo',
    ownerType: 'Organization',
    actionsCanApprovePrs: true,
    allowAutoMerge: true,
    hasAgentGeneratedLabel: true,
    configuredSecrets: new Set([FACTORY_SETUP_CONFIG.recommendedCiSecret]),
    billingMode: 'org',
  });
  expect(ready.every((item) => item.ok)).toBe(true);
});

test('evaluateProviderStatuses reports all 4 providers in priority order', () => {
  const seatConfigured = evaluateProviderStatuses({
    repo: 'octo/repo',
    ownerType: 'User',
    actionsCanApprovePrs: true,
    allowAutoMerge: true,
    hasAgentGeneratedLabel: true,
    configuredSecrets: new Set([FACTORY_SETUP_CONFIG.requiredSeatSecret]),
    billingMode: 'seat',
  });
  expect(seatConfigured.map((p) => [p.priority, p.provider, p.state])).toEqual([
    [1, 'Codex', 'ok'],
    [2, 'Claude Code', 'warn'],
    [3, 'Google Antigravity', 'unsupported'],
    [4, 'Grok', 'unsupported'],
  ]);

  const orgConfigured = evaluateProviderStatuses({
    repo: 'octo/repo',
    ownerType: 'Organization',
    actionsCanApprovePrs: true,
    allowAutoMerge: true,
    hasAgentGeneratedLabel: true,
    configuredSecrets: new Set(),
    billingMode: 'org',
  });
  expect(orgConfigured.map((p) => [p.priority, p.provider, p.state])).toEqual([
    [1, 'Codex', 'ok'],
    [2, 'Claude Code', 'ok'],
    [3, 'Google Antigravity', 'unsupported'],
    [4, 'Grok', 'unsupported'],
  ]);

  const report = formatProviderStatusReport(seatConfigured);
  expect(report).toContain('1. [ok] Codex:');
  expect(report).toContain('2. [warn] Claude Code:');
  expect(report).toContain('3. [unsupported] Google Antigravity:');
  expect(report).toContain('4. [unsupported] Grok:');
});

test('buildPatGuide and formatPatGuide pre-fill URLs and list all copy-pasteable form values', () => {
  const copilot = buildPatGuide('octo/example-repo', 'copilot');
  expect(copilot.secretName).toBe('COPILOT_GITHUB_TOKEN');
  expect(copilot.tokenName).toBe('example-repo-factory-copilot');
  expect(copilot.resourceOwner).toBe('octo');
  expect(copilot.url).toContain('name=example-repo-factory-copilot');
  expect(copilot.url).toContain('target_name=octo');
  expect(copilot.url).toContain('copilot_requests=read');
  const copilotText = formatPatGuide(copilot);
  expect(copilotText).toContain('Token name:        example-repo-factory-copilot');
  expect(copilotText).toContain('Account -> Copilot Requests: Read-only');

  const ci = buildPatGuide('octo/example-repo', 'ci-trigger');
  expect(ci.secretName).toBe('GH_AW_CI_TRIGGER_TOKEN');
  expect(ci.tokenName).toBe('example-repo-factory-ci-trigger');
  expect(ci.url).toContain('contents=write');
  expect(ci.url).toContain('pull_requests=write');
  const ciText = formatPatGuide(ci);
  expect(ciText).toContain('Only select repositories -> octo/example-repo');
  expect(ciText).toContain('Repository -> Contents: Read and write');
  expect(ciText).toContain('Repository -> Pull requests: Read and write');
});
