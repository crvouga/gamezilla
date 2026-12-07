import { expect, test } from 'bun:test';
import { workflowJobs } from './workflow-jobs';

test('the restore verifier receives the production read-only database URL', () => {
  const drill = workflowJobs('infra.yml')['infra-restore-drill'];
  const verify = drill?.steps.find((step) =>
    step.run?.endsWith('@libs/infra-server-ts#verify:restore-drill')
  );
  expect(verify?.env?.['OBS_READONLY_DATABASE_URL']).toBe(
    '${{ secrets.OBS_READONLY_DATABASE_URL }}'
  );
});
