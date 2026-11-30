import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';
import { parseDuration } from '@pkgs/openslo-shared-ts/window';

export const ENVIRONMENT_PLACEHOLDER = '__ENVIRONMENT__';

const LOGS_UID = 'grafanacloud-logs';
const TRACES_UID = 'grafanacloud-traces';

function explorePath(pane: unknown): string {
  return `/explore?schemaVersion=1&orgId=1&panes=${encodeURIComponent(JSON.stringify({ a: pane }))}`;
}

export function logsPath(lookback: string): string {
  return explorePath({
    datasource: LOGS_UID,
    queries: [
      {
        refId: 'A',
        datasource: { type: 'loki', uid: LOGS_UID },
        expr: `{service_name="${SERVER_SERVICE_NAME}",deployment_environment_name="${ENVIRONMENT_PLACEHOLDER}"} | severity_text="ERROR"`,
      },
    ],
    range: { from: `now-${lookback}`, to: 'now' },
  });
}

export function tracesPath(lookback: string): string {
  return explorePath({
    datasource: TRACES_UID,
    queries: [
      {
        refId: 'A',
        datasource: { type: 'tempo', uid: TRACES_UID },
        queryType: 'traceql',
        query: `{resource.service.name="${SERVER_SERVICE_NAME}" && resource.deployment.environment.name="${ENVIRONMENT_PLACEHOLDER}" && status=error}`,
      },
    ],
    range: { from: `now-${lookback}`, to: 'now' },
  });
}

export function exploreLookback(lookback: string): string {
  const ms = parseDuration(lookback) ?? 0;
  return ms > (parseDuration('3d') ?? 0) ? '3d' : lookback;
}
