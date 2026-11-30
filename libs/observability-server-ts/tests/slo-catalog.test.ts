import { describe, expect, test } from 'bun:test';
import { parseObjectiveFiles } from '@libs/observability-server-ts/objective-files';
import {
  catalogIssues,
  indicatorIssues,
} from '@libs/observability-server-ts/slo-checks';
import type {
  CounterRatioIndicator,
  Indicator,
  MetricIndicator,
} from '@libs/observability-server-ts/slo-indicators';
import {
  INDICATORS,
  indicatorFor,
} from '@libs/observability-server-ts/slo-indicators';
import {
  RECORDED_CHECKS,
  SYNTHETIC_CHECK_DIMENSION,
} from '@libs/observability-server-ts/synthetic-checks';
import { objectiveFiles } from './specs';

function counterRatio(sli: string): CounterRatioIndicator {
  const found = metric(sli);
  if (found.kind !== 'counter-ratio') throw new Error(`${sli} is not a ratio`);
  return found;
}

function metric(sli: string): MetricIndicator {
  const found = indicatorFor(sli);
  if (found === undefined) {
    throw new Error(`no metric indicator ${sli}`);
  }
  return found;
}

describe('the live objective files and the indicator catalog', () => {
  test('keep the harness-measured objectives out of the catalog', () => {
    for (const file of objectiveFiles().filter((f) => !f.live)) {
      for (const sli of file.doc.slis)
        expect(indicatorFor(sli.name)).toBeUndefined();
    }
  });
});

describe('an indicator whose instrument is wrong', () => {
  const served = counterRatio('people-requests-served');
  const fast = metric('saves-and-loads-answered-within-half-a-second');

  test('a real indicator is clean', () => {
    for (const each of INDICATORS) expect(indicatorIssues(each)).toEqual([]);
  });

  test('a metric nobody emits', () => {
    expect(
      indicatorIssues({ ...served, metric: 'http.server.errors' })
    ).toEqual([
      'people-requests-served: no emitted metric named http.server.errors',
    ]);
  });

  test('a ratio over a histogram', () => {
    expect(
      indicatorIssues({ ...served, metric: 'http.server.request.duration' })
    ).toContain(
      'people-requests-served: counter-ratio needs a counter, but http.server.request.duration is a histogram'
    );
  });

  test('a dimension the metric does not have', () => {
    const bad: Indicator = {
      ...served,
      scope: [{ dimension: 'user.id', op: 'is', values: ['x'] }],
    };
    const [issue] = indicatorIssues(bad as MetricIndicator);
    expect(issue).toContain('http.server.requests has no dimension user.id');
  });

  test('a value the dimension never takes', () => {
    const bad: MetricIndicator = {
      ...served,
      good: [
        { dimension: 'app.http.status_class', op: 'is-not', values: ['6xx'] },
      ],
    };
    expect(indicatorIssues(bad)).toEqual([
      'people-requests-served: app.http.status_class is never "6xx" (it is one of 1xx, 2xx, 3xx, 4xx, 5xx)',
    ]);
  });

  test('a route group that does not exist', () => {
    const bad: MetricIndicator = {
      ...served,
      scope: [
        {
          dimension: 'app.http.route_group',
          op: 'is',
          values: ['sync', 'syncing'],
        },
      ],
    };
    expect(indicatorIssues(bad)[0]).toContain('is never "syncing"');
  });

  test('an indicator in which every event is good', () => {
    expect(indicatorIssues({ ...served, good: [] })).toEqual([
      'people-requests-served: every event would be good; name what makes one good',
    ]);
  });

  test('a latency bound between two buckets', () => {
    const issues = indicatorIssues({
      ...fast,
      underSeconds: 0.6,
    } as MetricIndicator);
    expect(issues[0]).toContain(
      '0.6s is not a bucket boundary, so no series counts "at most 0.6s"'
    );
  });

  test('every latency bound the catalog uses is a bucket boundary of the histogram', () => {
    for (const each of INDICATORS) {
      if (each.kind === 'histogram-under')
        expect(indicatorIssues(each)).toEqual([]);
    }
  });
});

describe('the team checks from outside', () => {
  const checksOf = (indicator: MetricIndicator) =>
    indicator.scope.flatMap((m) =>
      m.dimension === SYNTHETIC_CHECK_DIMENSION ? m.values : []
    );

  test('are each counted by exactly one indicator, so none goes unjudged', () => {
    const counted = INDICATORS.flatMap(checksOf).sort();
    expect(counted).toEqual([...RECORDED_CHECKS].sort());
  });

  test('are judged in time slices and every judged objective has a tier', () => {
    const wrong = parseObjectiveFiles([
      {
        path: 'specs/auth/sign-in-sliced.openslo.yaml',
        text: `# live
apiVersion: openslo/v1
kind: SLI
metadata:
  name: sign-in-checks-passing
spec:
  ratioMetric:
    counter: false
    good:
      metricSource: { type: product, spec: { measures: passed } }
    total:
      metricSource: { type: product, spec: { measures: ran } }
---
apiVersion: openslo/v1
kind: SLO
metadata:
  name: sign-in-by-occurrence
spec:
  service: auth
  indicatorRef: sign-in-checks-passing
  timeWindow:
    - duration: 7d
      isRolling: true
  budgetingMethod: Occurrences
  objectives:
    - displayName: kept
      target: 0.97
`,
      },
    ]);
    const issues = catalogIssues([...objectiveFiles(), ...wrong]);
    expect(issues).toContain(
      'specs/auth/sign-in-sliced.openslo.yaml: SLO sign-in-by-occurrence must be budgeted by Timeslices: each sample is one run of a check'
    );
    expect(
      issues.some((i) =>
        i.includes('sign-in-by-occurrence needs exactly one tier label')
      )
    ).toBe(true);
  });
});
