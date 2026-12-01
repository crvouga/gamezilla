import { expect, test } from 'bun:test';
import { BUDGETS, report, type WorkflowRun } from './ci-duration';

function run(
  conclusion: string | null,
  seconds: number,
  status = 'completed'
): WorkflowRun {
  return {
    event: 'pull_request',
    head_branch: 'feature',
    display_title: 'Verify PR · pr #1',
    conclusion,
    status,
    created_at: '2026-11-30T00:00:00+00:00',
    updated_at: `2026-11-30T00:00:${String(seconds).padStart(2, '0')}+00:00`,
    html_url: 'https://example.test/run',
  };
}

// regression: cd-duration-omits-failures
test('duration reports count failures, cancellations and incomplete runs beside successful p95', () => {
  const lines: string[] = [];
  report(
    'Verify PR',
    [
      run('success', 10),
      run('success', 20),
      run('failure', 1),
      run('cancelled', 2),
      run('skipped', 3),
      run(null, 0, 'queued'),
    ],
    new Date('2026-11-30T00:00:30+00:00'),
    (line) => lines.push(line)
  );
  const output = lines.join('\n');
  expect(output).toContain('successful p95: 20s (n=2)');
  expect(output).toContain(
    '2 successful, 1 failed, 1 cancelled, 1 skipped, 1 incomplete'
  );
});

test('a run past the ceiling is listed and counted as missed', () => {
  const lines: string[] = [];
  const missed = report(
    'Verify PR',
    [{ ...run('success', 0), updated_at: '2026-11-30T00:02:01+00:00' }],
    new Date('2026-11-30T00:05:00+00:00'),
    (line) => lines.push(line)
  );
  expect(missed).toBe(1);
  expect(lines.at(-1)).toBe('https://example.test/run (121s, success)');
});

test('runs of another workflow stage are not counted', () => {
  const lines: string[] = [];
  report(
    'Release',
    [run('success', 10)],
    new Date('2026-11-30T00:00:30+00:00'),
    (line) => lines.push(line)
  );
  expect(lines).toEqual([
    'Release: 0 successful, 0 failed, 0 cancelled, 0 skipped, 0 incomplete, 0 at or above 180s target, 0 over 300s ceiling',
  ]);
});

test('duration ceilings come from the budget file and a high p95 warns before a breach', () => {
  expect(BUDGETS['Verify PR']).toEqual({
    workflow: 'verify-pr.yml',
    targetSeconds: 60,
    ceilingSeconds: 120,
  });
  expect(BUDGETS.Release).toEqual({
    workflow: 'deploy.yml',
    targetSeconds: 180,
    ceilingSeconds: 300,
  });
  const lines: string[] = [];
  report(
    'Verify PR',
    [
      run('success', 50),
      { ...run('success', 0), updated_at: '2026-11-30T00:01:55+00:00' },
    ],
    new Date('2026-11-30T00:03:00+00:00'),
    (line) => lines.push(line)
  );
  expect(lines).toContain('Verify PR successful max: 115s (n=2)');
  expect(lines).toContain(
    '::warning::Verify PR p95 115s is above 80% of its 120s ceiling; remove the bottleneck before it breaches'
  );
});
