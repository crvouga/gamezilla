import { expect, test } from 'bun:test';

// regression: cd-duration-omits-failures
test('duration reports count failures, cancellations and incomplete runs beside successful p95', () => {
  const result = Bun.spawnSync(
    [
      'python3',
      '-B',
      '-c',
      `
import importlib.util
from datetime import datetime, timezone
spec = importlib.util.spec_from_file_location('duration', 'libs/tools-harness-ts/scripts/ci-duration.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
def run(conclusion, seconds, status='completed'):
    return dict(event='pull_request', conclusion=conclusion, status=status,
        created_at='2026-11-30T00:00:00+00:00',
        updated_at=f'2026-11-30T00:00:{seconds:02d}+00:00', html_url='https://example.test/run')
module.report('Verify PR', [run('success', 10), run('success', 20),
    run('failure', 1), run('cancelled', 2), run('skipped', 3),
    run(None, 0, 'queued')], datetime(2026, 11, 30, 0, 0, 30, tzinfo=timezone.utc))
`,
    ],
    {
      cwd: new URL('../../../', import.meta.url).pathname,
      stdout: 'pipe',
      stderr: 'pipe',
    }
  );
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  const output = result.stdout.toString();
  expect(output).toContain('successful p95: 20s (n=2)');
  expect(output).toContain(
    '2 successful, 1 failed, 1 cancelled, 1 skipped, 1 incomplete'
  );
});

test('duration ceilings come from the budget file and a high p95 warns before a breach', () => {
  const result = Bun.spawnSync(
    [
      'python3',
      '-B',
      '-c',
      `
import importlib.util
from datetime import datetime, timezone
spec = importlib.util.spec_from_file_location('duration', 'libs/tools-harness-ts/scripts/ci-duration.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
print(module.WORKFLOW_DURATION_SECONDS)
def run(seconds):
    return dict(event='pull_request', conclusion='success', status='completed',
        created_at='2026-11-30T00:00:00+00:00',
        updated_at=f'2026-11-30T00:01:{seconds:02d}+00:00', html_url='https://example.test/run')
module.report('Verify PR', [run(50), run(55)], datetime(2026, 11, 30, 0, 3, 0, tzinfo=timezone.utc))
`,
    ],
    {
      cwd: new URL('../../../', import.meta.url).pathname,
      stdout: 'pipe',
      stderr: 'pipe',
    }
  );
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  const output = result.stdout.toString();
  expect(output).toContain("'Verify PR': ('verify-pr.yml', 60, 120)");
  expect(output).toContain("'Release': ('deploy.yml', 180, 300)");
  expect(output).toContain('successful max: 115s (n=2)');
  expect(output).toContain(
    '::warning::Verify PR p95 115s is above 80% of its 120s ceiling'
  );
});
