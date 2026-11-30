import { join } from 'node:path';
import { chessGameShared } from '@libs/chess-game-shared-ts/chess-game';
import {
  type CatalogueLoadProgress,
  readCatalogueLoadProgress,
  recordCatalogueLoadProgress,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-progress';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { Cli } from './cli';
import { parseCli } from './cli';
import { PuzzleSnapshotIndexDeferral } from './defer-indexes';
import type { SeedStats } from './fast-path';
import { createSeedStats, PuzzleSeedFastPath } from './fast-path';
import type { ResolvedSeedProfile } from './profile';
import { formatProfileLabel, resolveSeedProfile } from './profile';
import { PuzzleIngestTally } from './puzzle-ingest';
import type { IteratePuzzleRowsOptions } from './puzzle-row-iterator';
import { PuzzleRowIterator } from './puzzle-row-iterator';
import { PuzzleSeedReporter } from './reporter';
import type { ResolvedSource } from './streaming';
import { PuzzleArchiveCache } from './streaming';
import { resolveToolingDatabaseUrl } from './tooling-database-url';

const REPO_ROOT = join(import.meta.dirname, '../../..');

type StreamContext = {
  cli: Cli;
  profile: ResolvedSeedProfile;
  resolved: ResolvedSource;
  db: SqlClient;
  fastPath: PuzzleSeedFastPath;
  reporter: PuzzleSeedReporter;
  log: Logger;
  resumeCursor: string | null;
};

type StreamRowState = {
  state: SeedStats;
  lastProgressBatchIdx: number;
};

const CHESS_PUZZLE_NAMESPACE =
  chessGameShared.turnGame.capabilities.puzzles?.namespace ?? '';

const NO_PRIOR_PROGRESS: CatalogueLoadProgress = {
  sourceEtag: null,
  cursor: null,
  finishedAt: null,
};

export type ChessPuzzleSeederStores = {
  readonly configStore: ObjectStore;
  readonly sourceStore: ObjectStore;
  readonly cacheStoreForDir: (cacheDir: string) => ObjectStore;
};

export type ChessPuzzleSeederPorts = {
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly http: HttpClient;
};

export class ChessPuzzleSeeder {
  readonly #cli: Cli;
  readonly #clock: Clock;
  readonly #timers: Timers;
  readonly #createId: CreateId;
  readonly #http: HttpClient;
  readonly #stores: ChessPuzzleSeederStores;

  static fromArgv(
    argv: string[],
    ports: ChessPuzzleSeederPorts,
    stores: ChessPuzzleSeederStores
  ): ChessPuzzleSeeder {
    return new ChessPuzzleSeeder(parseCli(argv), ports, stores);
  }

  constructor(
    config: Cli,
    ports: ChessPuzzleSeederPorts,
    stores: ChessPuzzleSeederStores
  ) {
    this.#cli = config;
    this.#clock = ports.clock;
    this.#timers = ports.timers;
    this.#createId = ports.createId;
    this.#http = ports.http;
    this.#stores = stores;
  }

  async run(): Promise<void> {
    const log = createLogger({
      name: 'db:seed-puzzles',
      now: this.#clock.now,
    });
    const reporter = new PuzzleSeedReporter({
      pretty: this.#cli.prettyOutput,
      logger: log,
      now: this.#clock.now,
    });
    const archiveCache = new PuzzleArchiveCache({
      log,
      http: this.#http,
      now: this.#clock.now,
      cacheStore: this.#stores.cacheStoreForDir(this.#cli.cacheDir),
      sourceStore: this.#stores.sourceStore,
    });
    const resolved = await this.#resolveArchive(archiveCache, reporter);
    if (this.#cli.dryRun) {
      await this.#runDryRun(resolved, reporter);
      return;
    }
    await this.#runSeed(resolved, reporter, log);
  }

  async #createSqlClient(databaseUrl: string): Promise<{ db: SqlClient }> {
    const { sqlClient } = await openPgClient({
      connectionString: databaseUrl,
      dbScope: createPostgresDbScope('public'),
      clientOptions: {
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        application_name: 'seed:puzzles',
      },
    });
    return { db: sqlClient };
  }

  #iterateProgressOptions(
    reporter: PuzzleSeedReporter
  ): IteratePuzzleRowsOptions {
    return {
      onParsedRowCount: ({ parsedRows }) => {
        reporter.parseProgress(parsedRows);
      },
      progressEveryDataRows: 25_000,
    };
  }

  async #persistResumeCursor(args: {
    db: SqlClient;
    state: SeedStats;
    sourceEtag: string;
  }): Promise<void> {
    const { db, state, sourceEtag } = args;
    if (state.lastPuzzleId === null) return;
    await this.#recordProgress(db, {
      sourceEtag,
      cursor: state.lastPuzzleId,
      finishedAt: null,
    });
  }

  async #recordProgress(
    db: SqlClient,
    progress: CatalogueLoadProgress & { readonly sourceEtag: string }
  ): Promise<void> {
    await recordCatalogueLoadProgress(db, {
      namespace: CHESS_PUZZLE_NAMESPACE,
      progress,
      at: new Date(this.#clock.now()).toISOString(),
    });
  }

  async #resolveArchive(
    archiveCache: PuzzleArchiveCache,
    reporter: PuzzleSeedReporter
  ): Promise<ResolvedSource> {
    const cli = this.#cli;
    reporter.phase('Lichess puzzle seed', {
      source: cli.source,
      cacheDir: cli.cacheDir,
      profile: cli.profile,
      limit: cli.limit,
      dryRun: cli.dryRun,
      prettyOutput: cli.prettyOutput,
    });
    reporter.phase('Resolve puzzle archive (HEAD / cache / download)', {
      cacheDir: cli.cacheDir,
    });
    const resolved = await archiveCache.ensureCachedArchive({
      source: cli.source,
      cacheDir: cli.cacheDir,
      onDownloadProgress: (p) => reporter.downloadProgress(p),
    });
    reporter.endDownloadProgressLine();
    reporter.phase('Archive ready', {
      path: resolved.displayPath,
      isZst: resolved.isZst,
      etagPreview:
        resolved.etag.length > 48
          ? `${resolved.etag.slice(0, 48)}…`
          : resolved.etag,
    });
    return resolved;
  }

  async #runDryRun(
    resolved: ResolvedSource,
    reporter: PuzzleSeedReporter
  ): Promise<void> {
    const cli = this.#cli;
    reporter.phase('Dry run — parse CSV only (no database writes)', {
      path: resolved.displayPath,
    });
    const tally = new PuzzleIngestTally();
    try {
      await new PuzzleRowIterator().iterate(
        resolved,
        async (row) => {
          if (tally.accept(row) === null) return true;
          return cli.limit === null || tally.accepted < cli.limit;
        },
        this.#iterateProgressOptions(reporter)
      );
    } finally {
      reporter.endParseProgressLine();
    }
    reporter.phase('Dry run complete', {
      validPuzzleRowsSeen: tally.accepted,
      skipped: tally.skipped(),
    });
  }

  #shouldSkipResumedRow(
    row: Record<string, unknown>,
    resumeCursor: string | null
  ): boolean {
    if (resumeCursor === null) return false;
    const id = String(row['PuzzleId'] ?? '').trim();
    return id.length > 0 && (id < resumeCursor || id === resumeCursor);
  }

  async #maybeFlushBatch(args: {
    ctx: StreamContext;
    rowState: StreamRowState;
  }): Promise<void> {
    const { ctx, rowState } = args;
    if (rowState.state.batch.length < ctx.profile.batchSize) return;
    await ctx.fastPath.flushPuzzleBatchFast({
      reporter: ctx.reporter,
      state: rowState.state,
      createId: this.#createId,
      now: this.#clock.now,
    });
    if (
      rowState.state.batchesFlushed - rowState.lastProgressBatchIdx >=
      ctx.profile.progressEvery
    ) {
      await this.#persistResumeCursor({
        db: ctx.db,
        state: rowState.state,
        sourceEtag: ctx.resolved.etag,
      });
      rowState.lastProgressBatchIdx = rowState.state.batchesFlushed;
    }
    if (
      ctx.profile.checkpointEvery > 0 &&
      rowState.state.batchesFlushed % ctx.profile.checkpointEvery === 0
    ) {
      await ctx.fastPath.runInterimMaintenance({
        reporter: ctx.reporter,
        state: rowState.state,
        deferIndexes: ctx.profile.deferIndexes,
        checkpointEvery: ctx.profile.checkpointEvery,
      });
    }
    await ctx.fastPath.sleep(ctx.profile.paceMs);
  }

  async #processPuzzleRow(args: {
    ctx: StreamContext;
    rowState: StreamRowState;
    row: Record<string, unknown>;
  }): Promise<boolean> {
    const { ctx, rowState, row } = args;
    if (this.#shouldSkipResumedRow(row, ctx.resumeCursor)) return true;
    const tableRow = rowState.state.tally.accept(row);
    if (tableRow === null) return true;
    rowState.state.batch.push({ puzzleId: tableRow.id, row: tableRow });
    rowState.state.processed += 1;
    rowState.state.lastPuzzleId = tableRow.id;
    await this.#maybeFlushBatch({ ctx, rowState });
    return ctx.cli.limit === null || rowState.state.processed < ctx.cli.limit;
  }

  async #streamPuzzles(ctx: StreamContext): Promise<SeedStats> {
    const rowState: StreamRowState = {
      state: createSeedStats(
        ctx.resumeCursor,
        this.#clock.now,
        new PuzzleIngestTally()
      ),
      lastProgressBatchIdx: 0,
    };
    ctx.reporter.phase('Stream puzzles into chess_puzzles (fast path)', {
      profile: formatProfileLabel(this.#cli, ctx.profile),
      batchSize: ctx.profile.batchSize,
      paceMs: ctx.profile.paceMs,
      checkpointEvery: ctx.profile.checkpointEvery,
      progressEvery: ctx.profile.progressEvery,
      deferIndexes: ctx.profile.deferIndexes,
    });
    try {
      await new PuzzleRowIterator().iterate(
        ctx.resolved,
        (row) => this.#processPuzzleRow({ ctx, rowState, row }),
        this.#iterateProgressOptions(ctx.reporter)
      );
    } finally {
      ctx.reporter.endParseProgressLine();
    }
    await ctx.fastPath.flushPuzzleBatchFast({
      reporter: ctx.reporter,
      state: rowState.state,
      createId: this.#createId,
      now: this.#clock.now,
    });
    await this.#persistResumeCursor({
      db: ctx.db,
      state: rowState.state,
      sourceEtag: ctx.resolved.etag,
    });
    return rowState.state;
  }

  #maybeReportAlreadyComplete(args: {
    cli: Cli;
    resolved: ResolvedSource;
    prior: CatalogueLoadProgress;
    reporter: PuzzleSeedReporter;
  }): boolean {
    const { cli, resolved, prior, reporter } = args;
    if (cli.noResume) return false;
    if (prior.finishedAt === null || prior.finishedAt.length === 0)
      return false;
    if (prior.sourceEtag !== resolved.etag) return false;
    reporter.phase('Already complete for this source fingerprint — exiting', {
      etag: resolved.etag,
      finishedAt: prior.finishedAt,
    });
    return true;
  }

  #resolveResumeCursor(args: {
    cli: Cli;
    resolved: ResolvedSource;
    prior: CatalogueLoadProgress;
    reporter: PuzzleSeedReporter;
  }): string | null {
    const { cli, resolved, prior, reporter } = args;
    const cursor =
      cli.noResume || prior.sourceEtag !== resolved.etag ? null : prior.cursor;
    if (cursor !== null) {
      reporter.phase('Resume from saved cursor', {
        resumeAfterPuzzleId: cursor,
      });
    }
    return cursor;
  }

  async #runSeedInner(args: {
    cli: Cli;
    profile: ResolvedSeedProfile;
    resolved: ResolvedSource;
    reporter: PuzzleSeedReporter;
    log: Logger;
    db: SqlClient;
    fastPath: PuzzleSeedFastPath;
    prior: CatalogueLoadProgress;
  }): Promise<void> {
    const { cli, profile, resolved, reporter, db, fastPath, prior } = args;
    const resumeCursor = this.#resolveResumeCursor({
      cli,
      resolved,
      prior,
      reporter,
    });
    const stats = await this.#streamPuzzles({
      cli,
      profile,
      resolved,
      db,
      fastPath,
      reporter,
      log: args.log,
      resumeCursor,
    });
    await this.#recordProgress(db, {
      sourceEtag: resolved.etag,
      cursor: stats.lastPuzzleId,
      finishedAt: new Date(this.#clock.now()).toISOString(),
    });
    await fastPath.runFinalMaintenance({
      reporter,
      rebuildIndexes: profile.rebuildIndexes,
    });
    reporter.phase('seed:puzzles: done', {
      processed: stats.processed,
      rowsInserted: stats.rowsInserted,
      skipped: stats.tally.skipped(),
      batchesFlushed: stats.batchesFlushed,
      totalMs: Math.round(this.#clock.now() - stats.startedAt),
      etagPreview:
        resolved.etag.length > 48
          ? `${resolved.etag.slice(0, 48)}…`
          : resolved.etag,
    });
  }

  async #runSeed(
    resolved: ResolvedSource,
    reporter: PuzzleSeedReporter,
    log: Logger
  ): Promise<void> {
    const cli = this.#cli;
    reporter.phase('Connect database (single TCP session)', {
      note: 'Schema (the puzzle catalogue and its load) must already exist; run `bun run db:migrate` first on a fresh database.',
    });
    const { databaseUrl } = await resolveToolingDatabaseUrl({
      configStore: this.#stores.configStore,
      http: this.#http,
      repoRoot: REPO_ROOT,
      surface: 'chess:seed-puzzles',
    });
    const { db: sqlClient } = await this.#createSqlClient(databaseUrl);
    const fastPath = new PuzzleSeedFastPath(sqlClient, {
      timers: this.#timers,
      log,
    });
    try {
      const managed = await fastPath.applySessionTuning();
      const profile = resolveSeedProfile({ cli, managed });
      reporter.phase('Seed profile resolved', {
        profile: formatProfileLabel(cli, profile),
        managedDetected: profile.managedDetected,
        batchSize: profile.batchSize,
        paceMs: profile.paceMs,
        checkpointEvery: profile.checkpointEvery,
        progressEvery: profile.progressEvery,
        deferIndexes: profile.deferIndexes,
        rebuildIndexes: profile.rebuildIndexes,
      });
      const prior =
        (await readCatalogueLoadProgress(sqlClient, CHESS_PUZZLE_NAMESPACE)) ??
        NO_PRIOR_PROGRESS;
      if (
        this.#maybeReportAlreadyComplete({ cli, resolved, prior, reporter })
      ) {
        return;
      }
      if (profile.deferIndexes) {
        await new PuzzleSnapshotIndexDeferral(sqlClient, log).dropIndexes();
      }
      await this.#runSeedInner({
        cli,
        profile,
        resolved,
        reporter,
        log,
        db: sqlClient,
        fastPath,
        prior,
      });
    } finally {
      await sqlClient.disconnect();
    }
  }
}
