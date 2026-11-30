import { expect, test } from 'bun:test';
import { restoreDrillRequest } from './restore-drill-result';

type Gauge = {
  resourceMetrics: {
    resource: {
      attributes: { key: string; value: { stringValue?: string } }[];
    };
    scopeMetrics: {
      metrics: {
        name: string;
        gauge: {
          dataPoints: {
            asInt?: string;
            asDouble?: number;
            timeUnixNano: string;
            attributes: { key: string; value: { stringValue?: string } }[];
          }[];
        };
      }[];
    }[];
  }[];
};

function point(passed: boolean) {
  const request = restoreDrillRequest({
    passed,
    environment: 'prd',
    atMs: 1_790_000_000_000,
    version: 'abc',
  }) as Gauge;
  const resource = request.resourceMetrics[0];
  const metric = resource?.scopeMetrics[0]?.metrics[0];
  return {
    resource: Object.fromEntries(
      (resource?.resource.attributes ?? []).map((a) => [
        a.key,
        a.value.stringValue,
      ])
    ),
    name: metric?.name,
    point: metric?.gauge.dataPoints[0],
  };
}

test('a drill is one synthetic check sample named runtime.restoring-a-copy', () => {
  const { resource, name, point: sample } = point(true);
  expect(name).toBe('synthetic.check.result');
  expect(resource['deployment.environment.name']).toBe('prd');
  expect(resource['service.version']).toBe('abc');
  expect(sample?.timeUnixNano).toBe('1790000000000000000');
  expect(
    Object.fromEntries(
      (sample?.attributes ?? []).map((a) => [a.key, a.value.stringValue])
    )
  ).toEqual({
    'app.synthetic.check': 'runtime.restoring-a-copy',
    'deployment.environment.name': 'prd',
  });
});

test('a passing drill is 1 and a failing one 0', () => {
  const value = (passed: boolean) => {
    const sample = point(passed).point;
    return Number(sample?.asInt ?? sample?.asDouble);
  };
  expect(value(true)).toBe(1);
  expect(value(false)).toBe(0);
});
