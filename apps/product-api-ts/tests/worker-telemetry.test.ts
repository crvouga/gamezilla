import { expect, test } from 'bun:test';
import {
  collector,
  isDeployed,
  localMetricsCollector,
  ROOM_SERVICE_NAME,
} from '@apps/product-api-ts/worker-telemetry';
import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';

const METRICS_URL = 'https://metrics.example/v1/metrics';
const TRACES_URL = 'https://traces.example/v1/traces';

test('the API and the room server have distinct service names, so their telemetry stays apart', () => {
  expect(ROOM_SERVICE_NAME).not.toBe(SERVER_SERVICE_NAME);
});

test('a deployed Worker sends spans and logs to its collector, and its runtime metrics only locally', () => {
  const deployed = { DEPLOYMENT_PROTECTION: 'production' };
  expect(isDeployed(deployed)).toBe(true);
  expect(collector(deployed, ` ${TRACES_URL} `)).toBe(TRACES_URL);
  expect(localMetricsCollector(deployed, METRICS_URL)).toBeUndefined();
  expect(localMetricsCollector({}, ` ${METRICS_URL} `)).toBe(METRICS_URL);
  expect(collector({ OBSERVABILITY_ENABLED: '0' }, TRACES_URL)).toBe(
    undefined
  );
  expect(collector({}, '  ')).toBeUndefined();
});
