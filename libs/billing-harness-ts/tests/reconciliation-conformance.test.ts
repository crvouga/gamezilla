import { expect, test } from 'bun:test';
import {
  simulateTraces,
  type TlcRun,
} from '@libs/billing-harness-ts/reconciliation-tlc';
import {
  parseCounterexample,
  parseSimulationTrace,
  type TlaState,
} from '@libs/billing-harness-ts/tla-trace';
import { modelSteps, type ReplayReport, replay } from './reconciliation-replay';
import { manifest, pullRequestRun } from './reconciliation-runs';

const simulated = simulateTraces(manifest.conformance.simulation);

async function replayAll(
  traces: readonly (readonly TlaState[])[]
): Promise<readonly ReplayReport[]> {
  const reports: ReplayReport[] = [];
  for (const trace of traces) reports.push(await replay(modelSteps(trace)));
  return reports;
}

test('every TLC witness trace, replayed against the real projection, keeps it within the authority the model read', async () => {
  const runs = await Promise.all(
    manifest.conformance.witnesses.map(pullRequestRun)
  );
  const traces = runs.map((run, index) => {
    expect(
      'error' in run ? run.error : '',
      manifest.conformance.witnesses[index]
    ).toBe('');
    const states = parseCounterexample((run as TlcRun).output);
    expect(states.length).toBeGreaterThan(2);
    return states;
  });
  const reports = await replayAll(traces);
  for (const report of reports) expect(report.findings).toEqual([]);
  expect(reports.some((report) => report.endedConverged)).toBe(true);
  expect(
    reports.reduce((sum, report) => sum + report.applies, 0)
  ).toBeGreaterThan(0);
}, 60_000);

test('seeded TLC simulation traces, replayed against the real projection, conform at every step and converge when the model does', async () => {
  const modules = await simulated;
  expect('error' in modules ? modules.error : '').toBe('');
  const traces = (modules as readonly string[]).map(parseSimulationTrace);
  expect(traces.length).toBe(manifest.conformance.simulation.traces);
  const reports = await replayAll(traces);
  for (const report of reports) expect(report.findings).toEqual([]);
  expect(
    reports.reduce((sum, report) => sum + report.applies, 0)
  ).toBeGreaterThan(20);
  expect(reports.some((report) => report.staleApplies > 0)).toBe(true);
  expect(
    reports.filter((report) => report.endedConverged).length
  ).toBeGreaterThan(0);
}, 90_000);
