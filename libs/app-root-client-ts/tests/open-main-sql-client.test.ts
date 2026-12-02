import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { openMainSqlClient } from '@libs/app-env-client-ts/open-main-sql-client';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { BrowserTelemetry } from '@pkgs/observability-root-client-ts/browser';
import { createBrowserTelemetry } from '@pkgs/observability-root-client-ts/browser';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';

type FinishedSpan = {
  readonly name: string;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly status: { readonly code: number; readonly message?: string };
  readonly events: readonly { readonly name: string }[];
};

const finished: FinishedSpan[] = [];
const active = new Set<string>();
const exporter = {
  export(
    spans: readonly FinishedSpan[],
    done: (result: { code: number }) => void
  ) {
    finished.push(...spans);
    done({ code: 0 });
  },
  shutdown: () => Promise.resolve(),
  forceFlush: () => Promise.resolve(),
};

function startTelemetry(): BrowserTelemetry {
  return createBrowserTelemetry({
    serviceName: 'open-main-sql-client',
    serviceVersion: '1',
    environment: 'test',
    buildSha: 'abc',
    registerGlobal: true,
    exporter,
    instrumentFetch: false,
    spanProcessors: [
      {
        onStart: (span) => {
          active.add(span.name);
        },
        onEnd: (span) => {
          active.delete(span.name);
        },
        forceFlush: () => Promise.resolve(),
        shutdown: () => Promise.resolve(),
      },
    ],
  });
}

/** Holds the telemetry runtime that one file-wide test run starts and stops. */
function telemetryRuntime() {
  let current: BrowserTelemetry | undefined;
  return {
    start: () => {
      current = startTelemetry();
    },
    current: () => present(current, 'browser telemetry runtime'),
  };
}

const runtime = telemetryRuntime();

beforeAll(() => {
  runtime.start();
});

// regression: local-database-startup-missing-awaited-spans
test('database connection is traced while the worker connection is pending', async () => {
  const connection = Promise.withResolvers<void>();
  const client = SqlClientImplMockingbirdSqlite.open();
  const logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    child: () => logger,
  };
  const pending = openMainSqlClient(
    'delayed-worker',
    TIMERS,
    logger,
    () =>
      new Proxy(client, {
        get(target, property) {
          if (property === 'connect') return () => connection.promise;
          return Reflect.get(target, property, target);
        },
      })
  );
  expect(active.has('db.connect')).toBe(true);
  connection.resolve();
  const opened = await pending;
  expect(active.has('db.connect')).toBe(false);
  await opened.disconnect();
});

afterAll(async () => {
  await runtime.current().shutdown();
  trace.disable();
});

const TIMERS = {
  setTimeout: () => 0,
  clearTimeout: () => undefined,
  setInterval: () => 0,
  clearInterval: () => undefined,
};

beforeEach(async () => {
  await runtime.current().forceFlush();
  finished.length = 0;
});

test('a failed durable open is reported with its cause', async () => {
  const warnings: string[] = [];
  const logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: (message: string) => warnings.push(message),
    error: () => undefined,
    child: () => logger,
  };

  await expect(openMainSqlClient('user-1', TIMERS, logger)).rejects.toThrow();
  await runtime.current().forceFlush();
  const opens = finished.filter((span) => span.name === 'db.open');
  expect(opens).toHaveLength(1);
  expect(opens[0]?.attributes[ATTR.DB_SYSTEM_NAME]).toBe('sqlite.opfs');
  expect(opens[0]?.status.code).toBe(SpanStatusCode.ERROR);
  expect(opens[0]?.status.message).toContain('local SQLite unavailable');
  expect(opens[0]?.events.map((event) => event.name)).toContain('exception');
  expect(warnings).toHaveLength(0);
});
