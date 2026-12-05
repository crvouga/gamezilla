import { expect, test } from 'bun:test';
import {
  detectBillingMode,
  evaluateProviderStatuses,
  evaluateReadiness,
  FACTORY_SETUP_CONFIG,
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
