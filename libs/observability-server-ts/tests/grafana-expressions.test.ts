import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, isString } from '@libs/observability-server-ts/json-shape';
import { expressionIssues } from '@libs/observability-server-ts/slo-checks';
import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';
import { REPO_ROOT } from './specs';

const DASHBOARDS = join(
  REPO_ROOT,
  'libs/infra-shared-ts/tofu/modules/observability-views/dashboards'
);

type Panel = {
  title: string;
  targets: { expr: string; datasource: { uid: string } }[];
};

function isTarget(value: unknown): value is Panel['targets'][number] {
  return (
    isRecord(value) &&
    isString(value['expr']) &&
    isRecord(value['datasource']) &&
    isString(value['datasource']['uid'])
  );
}

function isPanel(value: unknown): value is Panel {
  return (
    isRecord(value) &&
    isString(value['title']) &&
    Array.isArray(value['targets']) &&
    value['targets'].every(isTarget)
  );
}

/** The panels of a rendered dashboard; a panel that does not have the shape the checks read fails the test. */
function panelsOf(json: unknown): readonly Panel[] {
  if (!isRecord(json) || !Array.isArray(json['panels'])) {
    throw new Error('the dashboard has no panels');
  }
  const panels: readonly unknown[] = json['panels'];
  if (!panels.every(isPanel)) {
    throw new Error('a dashboard panel lacks a title, targets or expressions');
  }
  return panels.filter(isPanel);
}

type MetricTarget = { panel: string; expr: string };

function metricTargetsOf(panels: readonly Panel[]): MetricTarget[] {
  return panels.flatMap((panel) =>
    panel.targets
      .filter((target) => target.datasource.uid === 'metrics')
      .map((target) => ({ panel: panel.title, expr: target.expr }))
  );
}

function queryIssuesOf(file: string, metricTargets: MetricTarget[]): string[] {
  return metricTargets.flatMap(({ panel, expr }) =>
    expressionIssues(expr).map((issue) => `${file} / ${panel}: ${issue}`)
  );
}

describe('every dashboard query on metrics', () => {
  for (const file of readdirSync(DASHBOARDS).filter((name) =>
    name.endsWith('.json.tftpl')
  )) {
    test(`${file} selects only series the server emits, with labels they carry`, () => {
      const rendered = readFileSync(join(DASHBOARDS, file), 'utf8')
        .replaceAll('${environment}', 'example')
        .replaceAll('${metrics_uid}', 'metrics')
        .replaceAll('${logs_uid}', 'logs');
      const panels = panelsOf(JSON.parse(rendered));
      const issues = queryIssuesOf(file, metricTargetsOf(panels));
      expect(issues).toEqual([]);
    });

    // regression: target-info-join-drops-ended-isolates
    test(`${file} never joins target_info, which drops every isolate that has ended`, () => {
      const source = readFileSync(join(DASHBOARDS, file), 'utf8');
      expect(source).not.toContain('target_info');
    });
  }

  test('are not vacuous: the engineering dashboard really queries request metrics', () => {
    const source = readFileSync(
      join(DASHBOARDS, 'engineering.json.tftpl'),
      'utf8'
    );
    expect(source).toContain('http_server_requests_total');
  });
});

describe('a PromQL expression that drifted from the emitted metrics', () => {
  test.each([
    [
      `rate(http_server_requests_count{job="${SERVER_SERVICE_NAME}"}[5m])`,
      'selects http_server_requests_count, which no emitted metric produces',
    ],
    [
      'sum(http_server_requests_total{app_http_status_klass="5xx"})',
      'has no label app_http_status_klass',
    ],
    [
      'sum(http_server_requests_total{app_http_status_class="6xx"})',
      'is never "6xx"',
    ],
    [
      'sum(http_server_requests_total{app_http_route_group=~"sync|nope"})',
      'is never "nope"',
    ],
  ])('%s is reported', (expr, issue) => {
    expect(expressionIssues(expr).some((i) => i.includes(issue))).toBe(true);
  });

  test('a correct one is not', () => {
    expect(
      expressionIssues(
        `sum(rate(http_server_requests_total{job="${SERVER_SERVICE_NAME}",app_http_status_class="5xx",deployment_environment_name="prd"}[5m]))`
      )
    ).toEqual([]);
  });
});
