import type { Clock } from '@pkgs/clock-shared-ts/types';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import type {
  Ports,
  Runtime,
  Session,
} from '@pkgs/harness-root-shared-ts/runtime-types';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import type { MultiAppSolidDomSession } from '@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session';
import { createSignal } from 'solid-js';
import type { HarnessComposition } from './composition';
import { loadSolidDomSessionFactory } from './in-process-dom';
import { compositionMigratePostgres } from './migrate-composition';
import type { ProductExtra } from './ports';
import { HARNESS_START_MS } from './ports';
import { sessionSeed } from './session-defaults';
import {
  openFreshHarnessServerSql,
  openHarnessServerSqlFromSeedBytes,
} from './sql';
import type { HarnessSql } from './sql-types';
import { createSerializedRunFor } from './wait-pump';

// @io-wall-ok environment

export type InProcessRuntimeOptions = {
  readonly composition: HarnessComposition;
  readonly withDom?: boolean;
  readonly startTime?: number;
  readonly serverSql?: HarnessSql;
  readonly skipSeed?: boolean;
};

function defaultWithDom(): boolean {
  if (typeof process === 'undefined') return false;
  return (
    process.env['HARNESS_WITH_DOM'] === '1' || process.env['BUN_TEST'] === '1'
  );
}

async function openSeededServerSql(
  composition: HarnessComposition,
  clock: Clock
): Promise<HarnessSql> {
  const { ensureHarnessMockingbirdPostgresSeed } = await import(
    './boot-harness-mockingbird-postgres'
  );
  return openHarnessServerSqlFromSeedBytes(
    'harness_server',
    clock,
    (await ensureHarnessMockingbirdPostgresSeed(composition)).seedBytes
  );
}

async function openMigratedFreshServerSql(
  composition: HarnessComposition,
  clock: Clock,
  seed: bigint
): Promise<HarnessSql> {
  const serverSql = await openFreshHarnessServerSql(
    'harness_server',
    clock,
    seed
  );
  const pool = serverSql.pool;
  if (pool !== undefined) {
    await compositionMigratePostgres(composition)({
      sqlClient: serverSql.sqlClient,
      pool,
      now: clock.now,
    });
  }
  return serverSql;
}

async function openInProcessServerSql(
  opts: InProcessRuntimeOptions,
  skipSeed: boolean,
  session: Session
): Promise<HarnessSql> {
  if (opts.serverSql !== undefined) return opts.serverSql;
  return skipSeed
    ? openMigratedFreshServerSql(
        opts.composition,
        session.ports.clock,
        sessionSeed(session)
      )
    : openSeededServerSql(opts.composition, session.ports.clock);
}

export function inProcessRuntime(
  opts: InProcessRuntimeOptions
): Runtime<Ports & ProductExtra> {
  const withDom = opts.withDom ?? defaultWithDom();
  const skipSeed = opts.skipSeed ?? !defaultWithDom();
  const startTime =
    opts.startTime ?? (skipSeed ? wallClock.now() : HARNESS_START_MS);
  let runFor: ((durationMs: number) => Promise<void>) | null = null;
  return virtualTimeRuntime({
    startTime,
    waitForIdle: async () => {
      if (runFor === null) {
        throw new Error('inProcessRuntime: waitForIdle before extras wired');
      }
      await runFor(0);
    },
    advanceTime: async (_session, ms) => {
      if (runFor === null) {
        throw new Error('inProcessRuntime: advanceTime before extras wired');
      }
      await runFor(ms);
    },
  }).with(async (session) => {
    const sql = await openInProcessServerSql(opts, skipSeed, session);
    const drainServerHttp: { current: () => Promise<void> } = {
      current: () => Promise.resolve(),
    };
    runFor = createSerializedRunFor(session.scheduler.underlying, {
      after: () => drainServerHttp.current(),
    });
    const [focusedActor, setFocusedActor] = createSignal<string>();
    const domSession: MultiAppSolidDomSession | undefined = withDom
      ? (await loadSolidDomSessionFactory())({
          onActorFocus: (actorId) => {
            setFocusedActor(actorId);
            void runFor?.(0).catch(() => undefined);
          },
          onActorBlur: () => setFocusedActor(undefined),
        })
      : undefined;
    return {
      sql,
      ui: {
        kind: 'solid-dom' as const,
        focusedActor,
        ...(domSession !== undefined ? { session: domSession } : {}),
        runFor,
      },
      http: { kind: 'in-process' as const },
      drainServerHttp,
    };
  });
}
