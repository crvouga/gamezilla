import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  checkOfFeature,
  checkResults,
  checkResultsRequest,
  metricsEndpoint,
  SYNTHETIC_CHECKS,
} from '@libs/observability-server-ts/synthetic-checks';
import { isSyntheticFeatureSource } from '@pkgs/gherkin-shared-ts/tags';
import { REPO_ROOT } from './specs';

function stringOf(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error(`expected a string, got ${typeof value}`);
  }
  return value;
}

function numberOf(value: unknown): number {
  if (typeof value !== 'number') {
    throw new Error(`expected a number, got ${typeof value}`);
  }
  return value;
}

function asArray(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error('expected an array');
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function field(value: unknown, key: string): unknown {
  if (!isRecord(value) || !(key in value)) {
    throw new Error(`expected a field named ${key}`);
  }
  return value[key];
}

function nth(value: unknown, index: number): unknown {
  const items = asArray(value);
  if (index >= items.length) throw new Error(`no element at ${index}`);
  return items[index];
}

function at(value: unknown, ...path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>(
    (node, step) =>
      typeof step === 'number' ? nth(node, step) : field(node, step),
    value
  );
}

function pointSummary(point: unknown): unknown[] {
  return [
    asArray(field(point, 'attributes')).map(
      (attribute) =>
        `${stringOf(field(attribute, 'key'))}=${stringOf(
          field(field(attribute, 'value'), 'stringValue')
        )}`
    ),
    stringOf(field(point, 'timeUnixNano')),
    numberOf(field(point, 'asDouble')),
  ];
}

function liveDomainsOf(manifest: unknown): ReadonlySet<string> {
  const domains =
    typeof manifest === 'object' &&
    manifest !== null &&
    'liveDomains' in manifest
      ? manifest.liveDomains
      : undefined;
  if (domains === undefined || domains === null) return new Set();
  return new Set(asArray(domains).map(stringOf));
}

function liveFeatures(): readonly string[] {
  const manifest: unknown = JSON.parse(
    readFileSync(join(REPO_ROOT, 'apps/product-ts/package.json'), 'utf8')
  );
  const liveDomains = liveDomainsOf(manifest);
  const specs = join(REPO_ROOT, 'specs');
  return readdirSync(specs, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((domain) =>
      readdirSync(join(specs, domain.name))
        .filter((file) => file.endsWith('.feature'))
        .map((file) => `specs/${domain.name}/${file}`)
        .filter(
          (uri) =>
            liveDomains.has(domain.name) ||
            isSyntheticFeatureSource(readFileSync(join(REPO_ROOT, uri), 'utf8'))
        )
    )
    .sort();
}

describe('the check names', () => {
  // regression: game-start-journeys-missing-health-indicators
  // regression: hearts-first-trick-unnamed-health-check
  // regression: chess-history-unnamed-health-check
  // regression: health-every-screen-opening-unnamed-check
  test('name exactly the features a health run runs', () => {
    const named = liveFeatures().map(checkOfFeature);
    expect(named).not.toContain(null);
    expect([...named].sort()).toEqual([...SYNTHETIC_CHECKS].sort());
  });

  // regression: space-return-journeys-unnamed-health-checks
  test('report both space recovery journeys by name', () => {
    expect(
      checkResults([
        {
          featureUri: 'specs/journeys/return-to-quoridor.feature',
          statuses: ['pass'],
        },
        {
          featureUri: 'specs/journeys/recover-game-session.feature',
          statuses: ['fail'],
        },
      ])
    ).toEqual([
      { check: 'journeys.return-to-quoridor', passed: true },
      { check: 'journeys.recover-game-session', passed: false },
    ]);
  });

  test('read a feature path, and nothing else', () => {
    expect(checkOfFeature('specs/auth/sign-in.feature')).toBe('auth.sign-in');
    expect(checkOfFeature('specs/auth/sign-in.openslo.yaml')).toBeNull();
    expect(checkOfFeature('specs/auth/not-a-check.feature')).toBeNull();
  });
});

describe("a run's results", () => {
  // regression: game-back-journey-unnamed-health-check
  test('records the result of leaving a Quoridor board and returning to the space', () => {
    expect(
      checkResults([
        {
          featureUri: 'specs/journeys/back-from-quoridor.feature',
          statuses: ['pass'],
        },
      ])
    ).toEqual([{ check: 'journeys.back-from-quoridor', passed: true }]);
  });

  test('pass a feature only when it decided scenarios and all of them passed', () => {
    expect(
      checkResults([
        {
          featureUri: 'specs/auth/sign-in.feature',
          statuses: ['pass', 'pass'],
        },
        {
          featureUri: 'specs/spaces/spaces.feature',
          statuses: ['pass', 'fail'],
        },
        { featureUri: 'specs/spaces/live-updates.feature', statuses: [] },
      ])
    ).toEqual([
      { check: 'auth.sign-in', passed: true },
      { check: 'spaces.spaces', passed: false },
      { check: 'spaces.live-updates', passed: false },
    ]);
  });

  test('refuse a live feature with no check name, so it cannot go unmeasured', () => {
    expect(() =>
      checkResults([
        { featureUri: 'specs/auth/new.feature', statuses: ['pass'] },
      ])
    ).toThrow('add it to SYNTHETIC_CHECKS');
  });
});

describe("a run's metrics", () => {
  test('become one gauge point per check, stamped with the environment', () => {
    const request = checkResultsRequest({
      results: [
        { check: 'auth.sign-in', passed: true },
        { check: 'spaces.spaces', passed: false },
      ],
      environment: 'prd',
      atMs: 1_790_000_000_123,
      version: 'abc',
    });
    const metric = at(
      request,
      'resourceMetrics',
      0,
      'scopeMetrics',
      0,
      'metrics',
      0
    );
    expect(at(metric, 'name')).toBe('synthetic.check.result');
    expect(
      asArray(at(metric, 'gauge', 'dataPoints')).map(pointSummary)
    ).toEqual([
      [
        ['app.synthetic.check=auth.sign-in', 'deployment.environment.name=prd'],
        '1790000000123000000',
        1,
      ],
      [
        [
          'app.synthetic.check=spaces.spaces',
          'deployment.environment.name=prd',
        ],
        '1790000000123000000',
        0,
      ],
    ]);
  });

  test('go to the collector metrics endpoint beside its traces one', () => {
    expect(metricsEndpoint('https://otlp-gateway.example/otlp/v1/traces')).toBe(
      'https://otlp-gateway.example/otlp/v1/metrics'
    );
    expect(metricsEndpoint('https://otlp-gateway.example/otlp/')).toBe(
      'https://otlp-gateway.example/otlp/v1/metrics'
    );
  });
});
