import { expect, test } from 'bun:test';
import { isJsonRecord } from './json-shape';
import { restoreDrillRequest } from './restore-drill-result';

function field(value: unknown, key: string): unknown {
  return isJsonRecord(value) ? value[key] : undefined;
}

function entry(value: unknown, index: number): unknown {
  return Array.isArray(value) ? value[index] : undefined;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function attributesOf(value: unknown): Record<string, string | undefined> {
  const attributes = Array.isArray(value) ? value : [];
  return Object.fromEntries(
    attributes.map((attribute): [string, string | undefined] => [
      textOf(field(attribute, 'key')) ?? '',
      textOf(field(field(attribute, 'value'), 'stringValue')),
    ])
  );
}

function point(passed: boolean) {
  const request = restoreDrillRequest({
    passed,
    environment: 'prd',
    atMs: 1_790_000_000_000,
    version: 'abc',
  });
  const resource = entry(field(request, 'resourceMetrics'), 0);
  const scope = entry(field(resource, 'scopeMetrics'), 0);
  const metric = entry(field(scope, 'metrics'), 0);
  const dataPoint = entry(field(field(metric, 'gauge'), 'dataPoints'), 0);
  return {
    resource: attributesOf(field(field(resource, 'resource'), 'attributes')),
    name: textOf(field(metric, 'name')),
    point: {
      timeUnixNano: textOf(field(dataPoint, 'timeUnixNano')),
      numericValue: field(dataPoint, 'asInt') ?? field(dataPoint, 'asDouble'),
      attributes: attributesOf(field(dataPoint, 'attributes')),
    },
  };
}

test('a drill is one synthetic check sample named runtime.restoring-a-copy', () => {
  const { resource, name, point: sample } = point(true);
  expect(name).toBe('synthetic.check.result');
  expect(resource['deployment.environment.name']).toBe('prd');
  expect(resource['service.version']).toBe('abc');
  expect(sample.timeUnixNano).toBe('1790000000000000000');
  expect(sample.attributes).toEqual({
    'app.synthetic.check': 'runtime.restoring-a-copy',
    'deployment.environment.name': 'prd',
  });
});

test('a passing drill is 1 and a failing one 0', () => {
  const value = (passed: boolean) => Number(point(passed).point.numericValue);
  expect(value(true)).toBe(1);
  expect(value(false)).toBe(0);
});
