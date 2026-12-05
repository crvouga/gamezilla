import { expect, test } from 'bun:test';
import {
  buildPatGuide,
  evaluateCiTriggerResponses,
  evaluateCopilotModelsResponse,
  formatPatGuide,
  validateTokenFormat,
} from './factory-setup-pat';
import {
  detectBillingMode,
  evaluateProviderStatuses,
  evaluateReadiness,
  FACTORY_SETUP_CONFIG,
  formatProviderStatusReport,
  formatReadinessReport,
  formatRepoLinks,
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
    [2, 'Claude', 'ok'],
    [3, 'Google Gemini', 'ok'],
    [4, 'Grok', 'ok'],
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
    [2, 'Claude', 'ok'],
    [3, 'Google Gemini', 'ok'],
    [4, 'Grok', 'ok'],
  ]);

  const report = formatProviderStatusReport(seatConfigured);
  expect(report).toContain('1. [ok] Codex:');
  expect(report).toContain('2. [ok] Claude:');
  expect(report).toContain('3. [ok] Google Gemini:');
  expect(report).toContain('4. [ok] Grok:');
});

test('buildPatGuide and formatPatGuide pre-fill URLs and list all copy-pasteable form values', () => {
  const copilot = buildPatGuide('octo/example-repo', 'copilot');
  expect(copilot.kind).toBe('copilot');
  expect(copilot.secretName).toBe('COPILOT_GITHUB_TOKEN');
  expect(copilot.tokenName).toBe('example-repo-factory-copilot');
  expect(copilot.resourceOwner).toBe('octo');
  expect(copilot.url).toContain('name=example-repo-factory-copilot');
  expect(copilot.url).toContain('target_name=octo');
  expect(copilot.url).toContain('user_copilot_requests=read');
  const copilotText = formatPatGuide(copilot);
  expect(copilotText).toContain(
    'Token name:        example-repo-factory-copilot'
  );
  expect(copilotText).toContain(
    'Account permissions -> Copilot Requests: Read-only'
  );
  expect(copilotText).toContain('Manage tokens:');

  const ci = buildPatGuide('octo/example-repo', 'ci-trigger');
  expect(ci.kind).toBe('ci-trigger');
  expect(ci.secretName).toBe('GH_AW_CI_TRIGGER_TOKEN');
  expect(ci.tokenName).toBe('example-repo-factory-ci-trigger');
  expect(ci.url).toContain('contents=write');
  expect(ci.url).toContain('pull_requests=write');
  const ciText = formatPatGuide(ci);
  expect(ciText).toContain('Only select repositories -> octo/example-repo');
  expect(ciText).toContain(
    'Repository permissions -> Contents: Read and write'
  );
  expect(ciText).toContain(
    'Repository permissions -> Pull requests: Read and write'
  );

  const rotated = buildPatGuide('octo/example-repo', 'copilot', '1205-0512');
  expect(rotated.tokenName).toBe('example-repo-factory-copilot-1205-0512');
  expect(rotated.tokenName.length).toBeLessThanOrEqual(40);
  expect(rotated.url).toContain('name=example-repo-factory-copilot-1205-0512');

  const links = formatRepoLinks('octo/example-repo');
  expect(links).toContain(
    'https://github.com/octo/example-repo/settings/actions'
  );
  expect(links).toContain(
    'https://github.com/octo/example-repo/settings/secrets/actions'
  );
  expect(links).toContain(
    'https://github.com/octo/example-repo/actions/workflows/issue-factory.yml'
  );
});

test('validateTokenFormat rejects empty, classic, oauth, and malformed tokens', () => {
  expect(validateTokenFormat('copilot', '   ').ok).toBe(false);
  const classic = validateTokenFormat(
    'copilot',
    'ghp_123456789012345678901234567890'
  );
  expect(classic.ok).toBe(false);
  if (!classic.ok) expect(classic.error).toContain('Classic PATs');
  const oauth = validateTokenFormat(
    'copilot',
    'gho_123456789012345678901234567890'
  );
  expect(oauth.ok).toBe(false);
  if (!oauth.ok) expect(oauth.error).toContain('OAuth tokens');
  expect(validateTokenFormat('copilot', 'github_pat_short').ok).toBe(false);
  expect(
    validateTokenFormat(
      'copilot',
      'github_pat_11ABCDEF0123456789_abcdef0123456789'
    ).ok
  ).toBe(true);
});

test('evaluateCopilotModelsResponse classifies valid, missing-permission, and rejected responses', () => {
  const valid = evaluateCopilotModelsResponse(
    200,
    JSON.stringify({ data: [{ id: 'gpt-5' }, { id: 'claude-sonnet-4.6' }] })
  );
  expect(valid.ok).toBe(true);
  if (valid.ok) expect(valid.summary).toContain('2 models advertised');

  const missingPerm = evaluateCopilotModelsResponse(
    401,
    'checking third-party user token: Personal Access Token does not have "Copilot Requests" permission'
  );
  expect(missingPerm.ok).toBe(false);
  if (!missingPerm.ok) {
    expect(missingPerm.error).toContain('Copilot Requests');
    expect(missingPerm.error).toContain('Read-only');
  }

  const badToken = evaluateCopilotModelsResponse(401, 'bad credentials');
  expect(badToken.ok).toBe(false);
  if (!badToken.ok)
    expect(badToken.error).toContain('invalid, revoked, or expired');

  const forbidden = evaluateCopilotModelsResponse(403, 'forbidden');
  expect(forbidden.ok).toBe(false);
  if (!forbidden.ok) expect(forbidden.error).toContain('HTTP 403');
});

test('evaluateCiTriggerResponses checks repository access, contents write, and pull requests access', () => {
  const ok = evaluateCiTriggerResponses({
    repo: 'octo/repo',
    repoStatus: 200,
    repoPayload: { permissions: { push: true } },
    pullsStatus: 200,
  });
  expect(ok.ok).toBe(true);

  const unauth = evaluateCiTriggerResponses({
    repo: 'octo/repo',
    repoStatus: 401,
    repoPayload: null,
    pullsStatus: 401,
  });
  expect(unauth.ok).toBe(false);

  const noRepoAccess = evaluateCiTriggerResponses({
    repo: 'octo/repo',
    repoStatus: 404,
    repoPayload: null,
    pullsStatus: 404,
  });
  expect(noRepoAccess.ok).toBe(false);
  if (!noRepoAccess.ok) {
    expect(noRepoAccess.error).toContain(
      'Only select repositories -> octo/repo'
    );
  }

  const noPush = evaluateCiTriggerResponses({
    repo: 'octo/repo',
    repoStatus: 200,
    repoPayload: { permissions: { push: false } },
    pullsStatus: 200,
  });
  expect(noPush.ok).toBe(false);
  if (!noPush.ok) expect(noPush.error).toContain('Contents: Read and write');

  const noPulls = evaluateCiTriggerResponses({
    repo: 'octo/repo',
    repoStatus: 200,
    repoPayload: { permissions: { push: true } },
    pullsStatus: 403,
  });
  expect(noPulls.ok).toBe(false);
  if (!noPulls.ok) expect(noPulls.error).toContain('Pull requests');
});
