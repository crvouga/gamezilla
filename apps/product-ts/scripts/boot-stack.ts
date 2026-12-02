// @io-wall-ok clock timers

import type { ChildProcess } from 'node:child_process';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { InfraHandles } from './boot-infra';
import { bootInfra } from './boot-infra';
import type { ApiTier, BillingProvider } from './boot-stack-services';
import {
  REPO_ROOT,
  resolveIdpState,
  startApiTier,
  startBillingProvider,
  startWeb,
  stopChild,
} from './boot-stack-services';
import type { DatabaseLink } from './database-link';
import type { PortReservation } from './free-port';
import { reservePort, waitForHttp } from './free-port';
import { startLoadBalancer } from './load-balancer';
import { configureLocalPopulation } from './local-population';
import { isolatedSharedDataEnv } from './local-shared-data-env';
import type { StackManifest } from './manifest';
import { instanceDataDir, writeManifest } from './manifest';
import type { StackOptions } from './stack-options';
import type { IdpState, StackIdps } from './start-idps';
import { startStackIdps } from './start-idps';
import {
  startSyntheticPopulationSidecars,
  syntheticPopulationStackSecrets,
} from './synthetic-population-sidecars';

export type LocalhostStack = {
  readonly manifest: StackManifest;
  readonly manifestPath: string;
  readonly databaseLink: DatabaseLink | null;
  stop(): Promise<void>;
};

async function stopIdps(idps: StackIdps): Promise<void> {
  await Promise.all([idps.google.close(), idps.apple.close()]);
}

async function bootInfraAndIdps(args: {
  readonly options: StackOptions;
  readonly dataDir: string;
  readonly apiOrigin: string;
  readonly idpReservations: {
    readonly google: PortReservation;
    readonly apple: PortReservation;
  };
  readonly idpState: IdpState;
}): Promise<{ infra: InfraHandles; idps: StackIdps }> {
  const infraPromise = bootInfra({
    options: args.options,
    dataDir: args.dataDir,
  });
  const { google, apple } = args.idpReservations;
  await google.release();
  await apple.release();
  const idpPromise = startStackIdps({
    apiOrigin: args.apiOrigin,
    ports: { google: google.port, apple: apple.port },
    state: args.idpState,
  });
  try {
    const [infra, idps] = await Promise.all([infraPromise, idpPromise]);
    await configureLocalPopulation(
      infra.databaseUrl,
      args.options.syntheticPopulationWorkers
    );
    return { infra, idps };
  } catch (error) {
    const [infraResult, idpResult] = await Promise.allSettled([
      infraPromise,
      idpPromise,
    ]);
    if (infraResult.status === 'fulfilled') await infraResult.value.stop();
    if (idpResult.status === 'fulfilled') await stopIdps(idpResult.value);
    throw error;
  }
}

type BillingAndApi = {
  readonly billing: BillingProvider;
  readonly api: ApiTier;
};

async function startBillingAndApi(args: {
  readonly sharedDataBindings?: Readonly<Record<string, string>>;
  readonly options: StackOptions;
  readonly apiOrigin: string;
  readonly idpEnv: Readonly<Record<string, string>>;
  readonly billingPort: number;
  readonly releaseBillingPort: () => Promise<void>;
  readonly webOrigin: string | null;
  readonly infra: InfraHandles;
  readonly dataDir: string;
  readonly syntheticPopulationSecrets: Readonly<Record<string, string>>;
  readonly unwind: () => Promise<void>;
}): Promise<BillingAndApi> {
  await args.releaseBillingPort();
  let billing: BillingProvider;
  try {
    billing = await startBillingProvider({
      apiOrigin: args.apiOrigin,
      port: args.billingPort,
      dataDir: args.dataDir,
    });
  } catch (error) {
    await args.unwind();
    throw error;
  }
  try {
    const api = await startApiTier({
      ...(args.sharedDataBindings === undefined
        ? {}
        : { sharedDataBindings: args.sharedDataBindings }),
      dataDir: args.dataDir,
      options: args.options,
      apiOrigin: args.apiOrigin,
      idpEnv: args.idpEnv,
      billing: {
        origin: billing.server.url,
        webhookSecret: billing.webhookSecret,
      },
      webOrigin: args.webOrigin,
      infraEnv: args.infra.env,
      nodeDatabaseUrl: args.infra.databaseLink?.url,
      syntheticPopulationSecrets: args.syntheticPopulationSecrets,
    });
    return { billing, api };
  } catch (error) {
    await billing.server.close();
    await args.unwind();
    throw error;
  }
}

function loopback(port: number): string {
  return `http://127.0.0.1:${String(port)}`;
}

function reserveStackPorts(options: StackOptions) {
  return {
    lbReservation: reservePort(),
    idpReservations: { google: reservePort(), apple: reservePort() },
    billingReservation: reservePort(),
    webReservation: options.withWeb ? reservePort(options.webPort ?? 0) : null,
  };
}

async function startApplicationClients(input: {
  dataDir: string;
  options: StackOptions;
  apiOrigin: string;
  webOrigin: string | null;
  webReservation: PortReservation | null;
  externalWeb: boolean;
  token: string;
}): Promise<() => Promise<void>> {
  const children: ChildProcess[] = [];
  const stop = async () => {
    await Promise.all(children.map(stopChild));
  };
  try {
    await startSyntheticPopulationSidecars({
      repoRoot: REPO_ROOT,
      origin: input.apiOrigin,
      count: input.options.syntheticPopulationWorkers,
      token: input.token,
      track: (child) => children.push(child),
    });
    await input.webReservation?.release();
    if (input.webOrigin !== null && !input.externalWeb)
      children.push(
        await startWeb({
          dataDir: input.dataDir,
          instanceId: input.options.instanceId,
          origin: input.webOrigin,
          apiOrigin: input.apiOrigin,
          frozen: input.options.frozenWeb,
          testHooks: input.options.testHooks,
        })
      );
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}

function backingServiceManifest(infra: InfraHandles) {
  return {
    databaseUrl: infra.databaseUrl,
    s3Endpoint: infra.s3Endpoint,
    observabilityCollectorUrl: infra.observabilityCollectorUrl,
    observabilityTraceDir: infra.observabilityTraceDir,
    observabilityTempoUrl: infra.observabilityTempoUrl,
    observabilityGrafanaUrl: infra.observabilityGrafanaUrl,
  };
}

function sharedSourceOptions(
  mode: 'shared' | 'isolated',
  env: Readonly<Record<string, string>>
) {
  return mode === 'isolated'
    ? { sharedDataBindings: isolatedSharedDataEnv(env) }
    : {};
}

function stackManifest(args: {
  readonly options: StackOptions;
  readonly dataDir: string;
  readonly api: ApiTier;
  readonly infra: InfraHandles;
  readonly origins: {
    readonly api: string;
    readonly web: string;
    readonly billing: string;
    readonly google: string;
    readonly apple: string;
  };
}): StackManifest {
  return {
    instanceId: args.options.instanceId,
    startedAtMs: Date.now(),
    apiOrigin: args.origins.api,
    apiNodes: args.api.backends,
    webOrigin: args.origins.web,
    idpOrigins: { google: args.origins.google, apple: args.origins.apple },
    billingOrigin: args.origins.billing,
    ...backingServiceManifest(args.infra),
    dataDir: args.dataDir,
  };
}

async function startIngress(
  reservation: PortReservation,
  backends: Parameters<typeof startLoadBalancer>[0]['backends'],
  options: StackOptions
): Promise<ReturnType<typeof startLoadBalancer>> {
  await reservation.release();
  const balancer = startLoadBalancer({
    port: reservation.port,
    backends,
    latency: {
      ms: options.edgeLatencyMs,
      sleep: (ms) => Bun.sleep(ms),
    },
  });
  await waitForHttp(`${balancer.origin}/api/health`);
  return balancer;
}

function stackProbes(
  infra: InfraHandles
): Pick<LocalhostStack, 'databaseLink'> {
  return {
    databaseLink: infra.databaseLink,
  };
}

type StackPorts = ReturnType<typeof reserveStackPorts>;

type RunningStack = {
  readonly infra: InfraHandles;
  readonly idps: StackIdps;
  readonly api: ApiTier;
  readonly billing: BillingProvider;
  readonly balancer: ReturnType<typeof startLoadBalancer>;
};

async function bootRunningStack(args: {
  readonly options: StackOptions;
  readonly dataDir: string;
  readonly sourceStorage: 'shared' | 'isolated';
  readonly ports: StackPorts;
  readonly idpState: IdpState;
  readonly syntheticPopulationSecrets: Readonly<Record<string, string>>;
  readonly apiOrigin: string;
  readonly webOrigin: string | null;
}): Promise<RunningStack> {
  const { options, dataDir, ports, apiOrigin, webOrigin } = args;
  const { infra, idps } = await bootInfraAndIdps({
    options,
    dataDir,
    apiOrigin,
    idpReservations: ports.idpReservations,
    idpState: args.idpState,
  });
  const { api, billing } = await startBillingAndApi({
    ...sharedSourceOptions(args.sourceStorage, infra.env),
    options,
    apiOrigin,
    idpEnv: idps.apiEnv,
    billingPort: ports.billingReservation.port,
    releaseBillingPort: () => ports.billingReservation.release(),
    webOrigin,
    infra,
    dataDir,
    syntheticPopulationSecrets: args.syntheticPopulationSecrets,
    unwind: async () => {
      await stopIdps(idps);
      await infra.stop();
    },
  });
  const balancer = await startIngress(
    ports.lbReservation,
    api.backends,
    options
  );
  return { infra, idps, api, billing, balancer };
}

async function unwindRunningStack(stack: RunningStack): Promise<void> {
  await Promise.all(stack.api.children.map(stopChild));
  await stopIdps(stack.idps);
  await stack.billing.server.close();
  await stack.balancer.stop();
  await stack.infra.stop();
}

export async function bootLocalhostStack(
  options: StackOptions,
  externalWeb = false,
  sourceStorage: 'shared' | 'isolated' = 'shared'
): Promise<LocalhostStack> {
  const dataDir = instanceDataDir(REPO_ROOT, options);
  const syntheticPopulationSecrets = syntheticPopulationStackSecrets(dataDir);
  const idpState = resolveIdpState(options, dataDir);
  const ports = reserveStackPorts(options);
  const webOrigin = ports.webReservation && loopback(ports.webReservation.port);
  const apiOrigin = loopback(ports.lbReservation.port);
  const billingOrigin = loopback(ports.billingReservation.port);

  const stack = await bootRunningStack({
    options,
    dataDir,
    sourceStorage,
    ports,
    idpState,
    syntheticPopulationSecrets,
    apiOrigin,
    webOrigin,
  });
  const stopClients = await startApplicationClients({
    dataDir,
    options,
    apiOrigin: stack.balancer.origin,
    webOrigin,
    webReservation: ports.webReservation,
    externalWeb,
    token: present(
      syntheticPopulationSecrets['POPULATION_WORKER_TOKEN'],
      'synthetic population worker token'
    ),
  }).catch(async (error: unknown) => {
    await unwindRunningStack(stack);
    throw error;
  });

  const manifest = stackManifest({
    options,
    dataDir,
    api: stack.api,
    infra: stack.infra,
    origins: {
      api: stack.balancer.origin,
      web: webOrigin ?? '',
      billing: billingOrigin,
      google: loopback(ports.idpReservations.google.port),
      apple: loopback(ports.idpReservations.apple.port),
    },
  });
  return {
    manifest,
    manifestPath: writeManifest(REPO_ROOT, manifest),
    ...stackProbes(stack.infra),
    async stop() {
      await stopClients();
      await unwindRunningStack(stack);
    },
  };
}
