import { expect, test } from 'bun:test';
import { sloAlerts, tiersFor } from '@libs/observability-server-ts/slo-alerts';
import type { OpenSloDoc } from '@pkgs/openslo-shared-ts/model';
import { objectiveFiles } from './specs';

function integrityDocument(): OpenSloDoc {
  const file = objectiveFiles().find((file) =>
    file.path.endsWith('request-success.openslo.yaml')
  );
  const slo = file?.doc.slos[0];
  const objective = slo?.objectives[0];
  if (file === undefined || slo === undefined || objective === undefined)
    throw new Error('Missing fixture');
  return {
    ...file.doc,
    slos: [{ ...slo, objectives: [{ ...objective, target: 1 }] }],
  };
}

// regression: slo-zero-budget-divides-by-zero
test('zero-tolerance objectives have no error budget to burn', () => {
  const doc = integrityDocument();
  const slo = doc.slos[0];
  if (slo === undefined) throw new Error('Missing SLO');
  expect(tiersFor(slo)).toEqual([]);
  expect(sloAlerts(slo).policies).toEqual([]);
});
