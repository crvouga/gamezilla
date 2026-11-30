import { describe, expect, test } from 'bun:test';
import { metricBackedSlos } from '@libs/observability-server-ts/slo-alerts';
import { objectiveFiles, readRepoFile } from './specs';

describe('the runbook', () => {
  const runbook = readRepoFile('docs/SLO_RUNBOOK.md');
  const coverage = readRepoFile('docs/SLO_COVERAGE.md');

  test('has a section for every judged objective, keyed by its name', () => {
    const slos = metricBackedSlos(objectiveFiles().map((file) => file.doc));
    for (const slo of slos) expect(runbook).toContain(`\n## ${slo.name}\n`);
  });

  test('and the coverage matrix names every live objective file', () => {
    for (const file of objectiveFiles().filter((f) => f.live))
      expect(coverage).toContain(file.path);
  });
});
