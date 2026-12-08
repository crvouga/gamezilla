import { expect, test } from 'bun:test';
import {
  buildSloSetupLinks,
  classifyDispatchProbeStatus,
  evaluateSloReadiness,
  formatPatCreationGuide,
  formatSloReadinessReport,
  formatWorkerCadenceGuide,
  isFineGrainedPat,
  type SloSetupSnapshot,
  validateDispatchTokenFormat,
} from './factory-slo-setup-model';

const BASE_SNAPSHOT: SloSetupSnapshot = {
  repo: 'acme/gamezilla',
  grafanaStackSlug: 'shortawning2091',
  productionEnvExists: true,
  dispatchSecretSet: true,
  workflowOnMain: true,
  missingLabels: [],
  lastInfraRun: {
    status: 'completed',
    conclusion: 'success',
    url: 'https://github.com/acme/gamezilla/actions/runs/42',
  },
  factoryCanPush: true,
};

test('buildSloSetupLinks produces prefilled GitHub PAT and Grafana direct URLs', () => {
  const links = buildSloSetupLinks('acme/gamezilla', 'shortawning2091');
  const patUrl = new URL(links.newFineGrainedPat);
  expect(`${patUrl.origin}${patUrl.pathname}`).toBe(
    'https://github.com/settings/personal-access-tokens/new'
  );
  expect(patUrl.searchParams.get('name')).toBe('grafana-slo-alert-dispatch');
  expect(patUrl.searchParams.get('target_name')).toBe('acme');
  expect(patUrl.searchParams.get('expires_in')).toBe('90');
  expect(patUrl.searchParams.get('contents')).toBe('write');
  expect(patUrl.searchParams.get('description')).toContain('acme/gamezilla');
  expect(links.productionEnv).toBe(
    'https://github.com/acme/gamezilla/settings/environments'
  );
  expect(links.infraWorkflow).toBe(
    'https://github.com/acme/gamezilla/actions/workflows/infra.yml'
  );
  expect(links.sloAlertWorkflow).toBe(
    'https://github.com/acme/gamezilla/actions/workflows/slo-alert-issues.yml'
  );
  expect(links.grafanaContactPoints).toBe(
    'https://shortawning2091.grafana.net/alerting/notifications'
  );
  expect(links.grafanaPolicies).toBe(
    'https://shortawning2091.grafana.net/alerting/routes'
  );
});

test('buildSloSetupLinks omits Grafana URLs when stack slug is unavailable', () => {
  const links = buildSloSetupLinks('acme/gamezilla', null);
  expect(links.grafanaContactPoints).toBeNull();
  expect(links.grafanaPolicies).toBeNull();
});

test('validateDispatchTokenFormat rejects empty, short, or whitespace tokens', () => {
  expect(validateDispatchTokenFormat('')).not.toBeNull();
  expect(validateDispatchTokenFormat('short')).not.toBeNull();
  expect(
    validateDispatchTokenFormat('github_pat_1234567890 1234')
  ).not.toBeNull();
  expect(
    validateDispatchTokenFormat('github_pat_1234567890abcdefghij')
  ).toBeNull();
  expect(isFineGrainedPat('github_pat_1234567890abcdefghij')).toBe(true);
  expect(isFineGrainedPat('ghp_1234567890abcdefghij')).toBe(false);
});

test('classifyDispatchProbeStatus maps GitHub API status codes to clear messages', () => {
  expect(classifyDispatchProbeStatus(204, 'acme/gamezilla').ok).toBe(true);
  expect(classifyDispatchProbeStatus(401, 'acme/gamezilla')).toMatchObject({
    ok: false,
  });
  expect(classifyDispatchProbeStatus(403, 'acme/gamezilla').message).toContain(
    'Contents: Read and write'
  );
  expect(classifyDispatchProbeStatus(404, 'acme/gamezilla').message).toContain(
    'Only select repositories'
  );
  expect(classifyDispatchProbeStatus(500, 'acme/gamezilla').message).toContain(
    'HTTP 500'
  );
});

test('evaluateSloReadiness reports ready when all checks pass', () => {
  const readiness = evaluateSloReadiness(BASE_SNAPSHOT);
  expect(readiness.ready).toBe(true);
  expect(readiness.nextActions).toEqual([]);
  const report = formatSloReadinessReport(BASE_SNAPSHOT, readiness);
  expect(report).toContain('Pipeline prerequisites are ready.');
  expect(report).toContain('Latest Infra run on main: success');
});

test('evaluateSloReadiness lists actionable next steps with links when incomplete', () => {
  const incomplete: SloSetupSnapshot = {
    ...BASE_SNAPSHOT,
    dispatchSecretSet: false,
    workflowOnMain: false,
    missingLabels: ['incident'],
  };
  const readiness = evaluateSloReadiness(incomplete);
  expect(readiness.ready).toBe(false);
  expect(readiness.nextActions).toHaveLength(2);
  expect(readiness.nextActions[0]).toContain(
    'https://github.com/settings/personal-access-tokens/new'
  );
  expect(readiness.nextActions[1]).toContain(
    'https://github.com/acme/gamezilla/pulls'
  );
});

test('guides include prefilled links and exact remaining step', () => {
  const links = buildSloSetupLinks('acme/gamezilla', 'shortawning2091');
  const patGuide = formatPatCreationGuide('acme/gamezilla', links);
  expect(patGuide).toContain(links.newFineGrainedPat);
  expect(patGuide).toContain('Only select repositories');
  expect(patGuide).toContain('acme/gamezilla');

  const cadenceGuide = formatWorkerCadenceGuide('acme/gamezilla', links);
  expect(cadenceGuide).toContain('every 5 minutes');
  expect(cadenceGuide).toContain('factory.ts prompt');
  expect(cadenceGuide).toContain(links.grafanaContactPoints ?? '');
});
