// @io-wall-ok network environment

import { join } from 'node:path';
import { runLocalMigrate } from '@apps/product-api-ts/scripts/run-local-postgres-migrate';
import { runLocalSeed } from '@apps/product-api-ts/scripts/run-local-postgres-seed';
import { createServer as createGitHubServer } from '@crvouga/mockingbird-service-github/server';
import { DEFAULT_TOKEN } from '@crvouga/mockingbird-service-openai';
import { createServer as createOpenAiServer } from '@crvouga/mockingbird-service-openai/server';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import {
  S3_ACCESS_KEY_ID,
  S3_BUCKET,
  S3_REGION,
  S3_SECRET_ACCESS_KEY,
  startS3Server,
} from '@pkgs/s3-server-ts/s3-server';
import type { DatabaseLink } from './database-link';
import { startDatabaseLink } from './database-link';
import { reservePort } from './free-port';
import { PRODUCTION_DATABASE } from './production-database';
import type { StackOptions } from './stack-options';
import { startObservabilityStack } from './start-observability-stack';

export type InfraHandles = {
  readonly databaseUrl: string;
  readonly databaseLink: DatabaseLink | null;
  readonly s3Endpoint: string | null;
  readonly observabilityCollectorUrl: string | null;
  readonly observabilityTraceDir: string | null;
  readonly observabilityTempoUrl: string | null;
  readonly observabilityGrafanaUrl: string | null;
  readonly env: Readonly<Record<string, string>>;
  stop(): Promise<void>;
};

async function freshPort(): Promise<number> {
  const reservation = reservePort();
  await reservation.release();
  return reservation.port;
}

export async function startPostgres(args: {
  readonly port: number;
  readonly dataDir: string;
  readonly skipLocalSeed: boolean;
}): Promise<{
  readonly url: string;
  stop(): Promise<void>;
}> {
  const postgres = await startMockingbirdPostgres({
    port: args.port,
    dataDir: join(args.dataDir, 'postgres'),
  });
  try {
    await runLocalMigrate(postgres.url);
    if (!args.skipLocalSeed) await runLocalSeed(postgres.url);
  } catch (error) {
    await postgres.stop();
    throw error;
  }
  return { url: postgres.url, stop: () => postgres.stop() };
}

export async function startS3(args: { readonly port: number }): Promise<{
  readonly endpoint: string;
  stop(): Promise<void>;
}> {
  const s3 = await startS3Server({ port: args.port });
  return { endpoint: s3.endpoint, stop: s3.stop };
}

export function startOpenAi(args: { readonly port: number }) {
  return createOpenAiServer({ port: args.port });
}

const BUG_REPORT_REPOSITORY = { owner: 'localhost', name: 'bug-reports' };

export async function startGitHub(args: { readonly port: number }) {
  const server = await createGitHubServer({ port: args.port });
  const made = await fetch(`${server.url}/__admin/github/repositories`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(BUG_REPORT_REPOSITORY),
  });
  if (!made.ok) {
    await server.close();
    throw new Error(
      `bug reports: the simulated GitHub made no repository (${String(made.status)})`
    );
  }
  return server;
}

async function startOutsideServices() {
  const openai = await startOpenAi({ port: await freshPort() });
  try {
    const gitHub = await startGitHub({ port: await freshPort() });
    return {
      openAiUrl: openai.url,
      gitHubUrl: gitHub.url,
      async close() {
        await gitHub.close();
        await openai.close();
      },
    };
  } catch (error) {
    await openai.close();
    throw error;
  }
}

export type InfraAddresses = {
  readonly databaseUrl: string;
  readonly openAiUrl: string;
  readonly gitHubUrl: string | null;
  readonly s3Endpoint: string | null;
  readonly observability: {
    readonly collectorUrl: string;
    readonly logsUrl: string;
    readonly metricsUrl: string;
  } | null;
};

export function infraEnv(infra: InfraAddresses): Record<string, string> {
  return {
    LOCALHOST_STACK: '1',
    DATABASE_URL: infra.databaseUrl,
    OPENAI_API_KEY: DEFAULT_TOKEN,
    OPENAI_BASE_URL: infra.openAiUrl,
    ...(infra.gitHubUrl === null
      ? {}
      : {
          GITHUB_ADMIN_TOKEN: 'stack',
          FEEDBACK_GITHUB_REPOSITORY: `${BUG_REPORT_REPOSITORY.owner}/${BUG_REPORT_REPOSITORY.name}`,
          FEEDBACK_GITHUB_API_ORIGIN: infra.gitHubUrl,
        }),
    ...objectStoreEnv(infra.s3Endpoint),
    ...(infra.observability === null
      ? {}
      : {
          OBSERVABILITY_COLLECTOR_URL: infra.observability.collectorUrl,
          OBSERVABILITY_LOGS_URL: infra.observability.logsUrl,
          OBSERVABILITY_METRICS_URL: infra.observability.metricsUrl,
        }),
  };
}

type OutsideServices = Awaited<ReturnType<typeof startOutsideServices>>;
type S3Services = Awaited<ReturnType<typeof startS3>>;
type ObservabilityServices = Awaited<
  ReturnType<typeof startObservabilityStack>
>;

type StartedInfra = {
  databaseLink: DatabaseLink | null;
  outside: OutsideServices | null;
  s3: S3Services | null;
  observability: ObservabilityServices | null;
};

async function startDatabaseLinkFor(
  options: StackOptions,
  postgresUrl: string
): Promise<DatabaseLink | null> {
  if (!options.productionDatabase) return null;
  return startDatabaseLink({
    upstreamUrl: postgresUrl,
    ...PRODUCTION_DATABASE,
    ...(process.env['STACK_DATABASE_PROFILE'] === '1'
      ? { statementSample: 1000 }
      : {}),
  });
}

async function startDependentInfra(
  args: { readonly options: StackOptions; readonly dataDir: string },
  postgresUrl: string,
  started: StartedInfra
): Promise<void> {
  started.databaseLink = await startDatabaseLinkFor(args.options, postgresUrl);
  started.outside = await startOutsideServices();
  started.s3 = args.options.withS3
    ? await startS3({ port: await freshPort() })
    : null;
  started.observability =
    args.options.observabilityBackend !== 'off'
      ? await startObservabilityStack({
          backend: args.options.observabilityBackend,
          dataDir: join(args.dataDir, 'observability'),
          instanceId: args.options.instanceId,
        })
      : null;
}

async function stopAfterFailedBoot(
  started: StartedInfra,
  postgres: { stop(): Promise<void> }
): Promise<void> {
  await Promise.allSettled([
    started.databaseLink?.stop(),
    started.s3?.stop(),
    started.outside?.close(),
    postgres.stop(),
  ]);
}

export async function bootInfra(args: {
  readonly options: StackOptions;
  readonly dataDir: string;
}): Promise<InfraHandles> {
  const postgres = await startPostgres({
    port: await freshPort(),
    dataDir: args.dataDir,
    skipLocalSeed: args.options.skipLocalSeed,
  });
  const started: StartedInfra = {
    databaseLink: null,
    outside: null,
    s3: null,
    observability: null,
  };
  try {
    await startDependentInfra(args, postgres.url, started);
  } catch (error) {
    await stopAfterFailedBoot(started, postgres);
    throw error;
  }
  const outside = present(started.outside, 'outside services');
  const { s3, observability, databaseLink } = started;

  return {
    databaseUrl: postgres.url,
    databaseLink,
    s3Endpoint: s3?.endpoint ?? null,
    observabilityCollectorUrl: observability?.collectorUrl ?? null,
    observabilityTraceDir: observability?.traceDir ?? null,
    observabilityTempoUrl: observability?.tempoUrl ?? null,
    observabilityGrafanaUrl: observability?.grafanaUrl ?? null,
    env: infraEnv({
      databaseUrl: postgres.url,
      openAiUrl: outside.openAiUrl,
      gitHubUrl: outside.gitHubUrl,
      s3Endpoint: s3?.endpoint ?? null,
      observability,
    }),
    async stop() {
      await observability?.stop();
      await s3?.stop();
      await outside.close();
      await databaseLink?.stop();
      await postgres.stop();
    },
  };
}

function objectStoreEnv(endpoint: string | null): Record<string, string> {
  if (endpoint === null) return {};
  return {
    S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY,
    S3_BUCKET,
    S3_REGION,
    S3_ENDPOINT: endpoint,
  };
}
