import { describe, expect, test } from 'bun:test';
import { expressionIssues } from '@libs/observability-server-ts/slo-checks';
import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';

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
