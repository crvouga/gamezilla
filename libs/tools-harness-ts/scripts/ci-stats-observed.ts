import type { HistoryStats } from './ci-stats-build';
import type { ConcurrencyStats } from './ci-stats-concurrency';
import { dist, duration, num, pairs, table } from './ci-stats-format';
import type { Distribution, WorkflowStats } from './ci-stats-history';

const TARGET_MINUTES = [5, 10, 15, 30];

function skippedNote(skippedRuns: number): string[] {
  if (skippedRuns === 0) return [];
  return [
    `**${String(skippedRuns)} runs were left out** because GitHub would not return their jobs after retries. Rerun \`bun ci:stats\` to fill them in; fetched runs are cached.`,
    '',
  ];
}

function measureRow(
  label: string,
  measure: Distribution,
  target: string
): string[] {
  return [
    label,
    String(measure.count),
    measure.count ? duration(measure.p95) : 'n/a',
    target,
  ];
}

function pullRequestMeasureTable(history: HistoryStats): string {
  return table(
    ['Pull request measure', 'Samples', 'P95', 'Target'],
    [
      measureRow(
        'Time to required verdict',
        history.prValidationSeconds,
        '90s'
      ),
      measureRow('Job queue wait', history.prJobQueueSeconds, '5s'),
    ]
  );
}

export function observedHistory(
  history: HistoryStats,
  skippedRuns: number
): string {
  return [
    '## Observed history (GitHub Actions)',
    '',
    ...skippedNote(skippedRuns),
    `${String(history.runs)} runs and ${String(history.jobs)} jobs, ${history.from.slice(0, 16)} to ${history.to.slice(0, 16)} UTC (${num(history.days)} days). Percentile columns use the units in their headings.`,
    '',
    pullRequestMeasureTable(history),
    '',
    'Per-run and per-job tables count every job that ran on a runner, and name the runner kind where hardware matters. **Self-hosted** is the fleet being replaced or grown; **GitHub-hosted** is a 2-core VM the workflows used before (and sometimes beside) it, so its durations differ from any self-hosted hardware, and account quotas can queue jobs across workflows. A run no runner took never executed and is left out of its per-run measures. Job durations are for jobs that succeeded: a failed job may have stopped early or hit a timeout.',
    '',
    '### Where jobs ran',
    '',
    placementTable(history),
    '',
    '### Per workflow',
    '',
    workflowTable(history.workflows),
    '',
    '### Agents needed to finish a typical run by a target time',
    '',
    'A floor: agent-seconds divided by the target, ignoring the longest-task limit and per-shard setup beyond what the history already contains.',
    '',
    targetTable(history.workflows),
    '',
    '### Per job family (busiest first)',
    '',
    familyTable(history),
    '',
    '### Concurrency',
    '',
    concurrencyTable(history),
    '',
    overlapTable(history.runningAll),
    '',
    '### Run starts by UTC hour',
    '',
    arrivalTable(history),
    '',
    '### Step durations (setup versus work)',
    '',
    table(
      ['Job family', 'Runner', 'Step', 'p50 / p90 / max'],
      history.steps
        .slice(0, 24)
        .map((s) => [s.family, s.kind, s.step, dist(s.duration, duration)])
    ),
  ].join('\n');
}

function workflowTable(workflows: readonly WorkflowStats[]): string {
  return table(
    [
      'Workflow',
      'Runs',
      'Executed',
      'Runs/day',
      'Triggers',
      'Outcomes',
      'Wall clock (finished)',
      'Wall clock (passed)',
      'Jobs/run',
      'Shards/run',
      'Agent time/run',
      'Agent-hours/day',
    ],
    workflows.map((w) => [
      w.workflow,
      String(w.runs),
      String(w.executedRuns),
      num(w.runsPerDay),
      pairs(w.events),
      pairs(w.conclusions),
      dist(w.wallClock, duration),
      dist(w.passingWallClock, duration),
      dist(w.jobsPerRun, num),
      dist(w.shardsPerRun, num),
      dist(w.agentSecondsPerRun, duration),
      num(w.agentHoursPerDay),
    ])
  );
}

function placementTable(history: HistoryStats): string {
  const labels = {
    'self-hosted': 'Self-hosted runner',
    'github-hosted': 'GitHub-hosted VM',
    none: 'No runner recorded (queued until cancelled, skipped, or failed to start)',
  } as const;
  return table(
    [
      'Where',
      'Jobs',
      'Agent-hours',
      'Active between (UTC)',
      'Wait p50 / p90 / max',
    ],
    history.placement.map((p) => [
      labels[p.kind],
      String(p.jobs),
      p.kind === 'none' ? '-' : num(p.agentHours),
      p.firstAt ? `${p.firstAt.slice(0, 16)} to ${p.lastAt.slice(0, 16)}` : '-',
      dist(p.wait, duration),
    ])
  );
}

function targetTable(workflows: readonly WorkflowStats[]): string {
  return table(
    [
      'Workflow',
      'Typical agent time',
      ...TARGET_MINUTES.map((m) => `${String(m)} min`),
    ],
    workflows.map((w) => [
      w.workflow,
      `${duration(w.agentSecondsPerRun.p50)} (p90 ${duration(w.agentSecondsPerRun.p90)})`,
      ...TARGET_MINUTES.map(
        (m) =>
          `${String(Math.ceil(w.agentSecondsPerRun.p50 / (m * 60)))} (p90 ${String(Math.ceil(w.agentSecondsPerRun.p90 / (m * 60)))})`
      ),
    ])
  );
}

function familyTable(history: HistoryStats): string {
  return table(
    [
      'Workflow',
      'Job family',
      'Runner',
      'Jobs',
      'Passed',
      'Failed',
      'Cancelled',
      'Passed duration p50 / p90 / max',
      'Queue wait p50 / p90 / max',
    ],
    history.families
      .slice(0, 30)
      .map((f) => [
        f.workflow,
        f.family,
        f.kind,
        String(f.jobs),
        String(f.succeeded),
        String(f.failed),
        String(f.cancelled),
        dist(f.duration, duration),
        dist(f.queueWait, duration),
      ])
  );
}

function concurrencyTable(history: HistoryStats): string {
  const row = (label: string, c: ConcurrencyStats) => [
    label,
    String(c.peak),
    c.peakAt.slice(0, 16),
    pairs(c.peakByWorkflow),
    `${String(c.levelP50)} / ${String(c.levelP90)} / ${String(c.levelP99)}`,
    duration(c.busySeconds),
  ];
  return table(
    [
      'Measure',
      'Peak',
      'Peak at (UTC)',
      'Peak made of',
      'While busy p50 / p90 / p99',
      'Busy time',
    ],
    [
      row('Running on self-hosted (capped by fleet size)', history.running),
      row('Running on GitHub-hosted', history.runningHosted),
      row('Running anywhere', history.runningAll),
      row('Running or queued for a runner, anywhere', history.demand),
    ]
  );
}

function overlapTable(running: ConcurrencyStats): string {
  const rows = Object.entries(running.overlapSeconds)
    .sort((a, b) => b[1] - a[1])
    .map(([pair, seconds]) => [pair, duration(seconds)]);
  return [
    'Time two workflows had jobs running at once (any runner):',
    '',
    table(['Workflows', 'Overlap'], rows),
  ].join('\n');
}

function arrivalTable(history: HistoryStats): string {
  const hours = Array.from({ length: 24 }, (_, hour) => String(hour));
  return table(
    ['Trigger', ...hours],
    Object.entries(history.arrivals).map(([event, counts]) => [
      event,
      ...counts.map(String),
    ])
  );
}
