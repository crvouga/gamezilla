import { expect, test } from 'bun:test';
import { CREDENTIAL_ENV } from '@libs/infra-shared-ts/tofu-command';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { workflowJobs } from './workflow-jobs';

test('Health and Infra supply the same GitHub credentials for production foundation', () => {
  const health = present(
    workflowJobs('health.yml')['health-prd'],
    'Health job'
  );
  const infra = present(
    workflowJobs('infra.yml')['infra-production'],
    'Infra job'
  );
  expect(health.env?.['SECRETS_ENV']).toBe('prd');
  for (const key of Object.values(CREDENTIAL_ENV.foundation)) {
    const value = health.env?.[key];
    expect(value).toBe(infra.env?.[key]);
    expect(value).toMatch(/^\$\{\{ (?:secrets|vars)\.[A-Z_]+ \}\}$/);
  }
  expect(health.steps.some((step) => step.run === 'bun run health:local')).toBe(
    true
  );
});
