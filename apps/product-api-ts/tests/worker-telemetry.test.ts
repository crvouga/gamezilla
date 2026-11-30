import { expect, test } from 'bun:test';
import {
  isDeployed,
  localCollector,
  ROOM_SERVICE_NAME,
} from '@apps/product-api-ts/worker-telemetry';
import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';

const METRICS_URL = 'https://metrics.example/v1/metrics';

test('the API and the room server have distinct service names, so their telemetry stays apart', () => {
  expect(ROOM_SERVICE_NAME).not.toBe(SERVER_SERVICE_NAME);
});

test('a deployed Worker sends to no collector, whatever addresses it is given', () => {
  const deployed = { DEPLOYMENT_PROTECTION: 'production' };
  expect(isDeployed(deployed)).toBe(true);
  expect(localCollector(deployed, METRICS_URL)).toBeUndefined();
  expect(localCollector({ OBSERVABILITY_ENABLED: '0' }, METRICS_URL)).toBe(
    undefined
  );
  expect(localCollector({}, ` ${METRICS_URL} `)).toBe(METRICS_URL);
  expect(localCollector({}, '  ')).toBeUndefined();
});
