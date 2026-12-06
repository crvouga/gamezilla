// @io-wall-ok process

import type { ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import type { StackPlan } from './stack-plan';
import type { ServiceName, StackServices } from './stack-services';
import type { startWeb } from './start-web';

export type ServiceContext = {
  readonly plan: StackPlan;
  readonly repoRoot: string;
  need<K extends ServiceName>(name: K): Promise<StackServices[K] | null>;
};

export type RunningService<T> = {
  readonly value: T;
  readonly children?: readonly ChildProcess[];
  stop(): Promise<void>;
};

type Service<K extends ServiceName> = (
  context: ServiceContext
) => Promise<RunningService<StackServices[K]> | null>;

async function required<K extends ServiceName>(
  context: ServiceContext,
  name: K
): Promise<StackServices[K]> {
  const value = await context.need(name);
  if (value === null) throw new Error(`the stack cannot run without ${name}`);
  return value;
}

export function createWebStarter(spawnWeb?: typeof startWeb): Service<'web'> {
  return async (context) => {
    const { plan } = context;
    if (plan.webOrigin === null) return null;
    const web = await import('./start-web');
    const launch = spawnWeb ?? web.startWeb;
    const child = await launch({
      dataDir: plan.dataDir,
      instanceId: plan.options.instanceId,
      origin: plan.webOrigin,
      apiOrigin: plan.apiOrigin,
      frozen: plan.options.frozenWeb,
      testHooks: plan.options.testHooks,
    });
    return {
      value: { origin: plan.webOrigin },
      children: [child],
      stop: () => web.stopChild(child),
    };
  };
}

const DEV_SERVICES: { readonly [K in ServiceName]: Service<K> } = {
  async postgres(context) {
    const { plan } = context;
    const [{ startPostgres }, { configureLocalPopulation }] = await Promise.all(
      [import('./boot-infra'), import('./local-population')]
    );
    const postgres = await startPostgres({
      port: plan.ports.postgres,
      dataDir: plan.dataDir,
      skipLocalSeed: true,
    });
    try {
      await configureLocalPopulation(
        postgres.url,
        plan.options.syntheticPopulationWorkers
      );
    } catch (error) {
      await postgres.stop();
      throw error;
    }
    let stopping = false;
    let cancelWait: () => void = () => undefined;
    const stopWait = new Promise<'stopped'>((resolve) => {
      cancelWait = () => resolve('stopped');
    });
    let seedTask: Promise<void> | null = null;
    if (!plan.options.skipLocalSeed) {
      seedTask = (async () => {
        try {
          const outcome = await Promise.race([
            context.need('server'),
            stopWait,
          ]);
          if (stopping || outcome === 'stopped') return;
          const { runLocalSeed } = await import(
            '@apps/product-api-ts/scripts/run-local-postgres-seed'
          );
          await runLocalSeed(postgres.url);
        } catch (error) {
          if (!stopping) {
            process.stderr.write(
              `[postgres] background seed skipped: ${error instanceof Error ? error.message : String(error)}\n`
            );
          }
        }
      })();
    }
    return {
      value: { databaseUrl: postgres.url },
      async stop() {
        stopping = true;
        cancelWait();
        if (seedTask !== null) await Promise.allSettled([seedTask]);
        await postgres.stop();
      },
    };
  },

  async openai({ plan }) {
    const { startOpenAi } = await import('./boot-infra');
    const server = await startOpenAi({ port: plan.ports.openAi });
    return { value: { url: server.url }, stop: () => server.close() };
  },

  async s3({ plan }) {
    if (!plan.options.withS3) return null;
    const { startS3 } = await import('./boot-infra');
    const s3 = await startS3({ port: plan.ports.s3 });
    return { value: { endpoint: s3.endpoint }, stop: s3.stop };
  },

  async observability({ plan }) {
    const backend = plan.options.observabilityBackend;
    if (backend === 'off') return null;
    const { startObservabilityStack } = await import(
      './start-observability-stack'
    );
    const { stop, ...value } = await startObservabilityStack({
      backend,
      dataDir: join(plan.dataDir, 'observability'),
      instanceId: plan.options.instanceId,
      ports: plan.ports.observability,
    });
    return { value, stop };
  },

  async idp({ plan }) {
    const [{ resolveIdpState }, { startStackIdps }] = await Promise.all([
      import('./boot-stack-services'),
      import('./start-idps'),
    ]);
    const idps = await startStackIdps({
      apiOrigin: plan.apiOrigin,
      ports: { google: plan.ports.google, apple: plan.ports.apple },
      state: resolveIdpState(plan.options, plan.dataDir),
    });
    return {
      value: {
        google: idps.google.url,
        apple: idps.apple.url,
        apiEnv: idps.apiEnv,
        adminIdentities: idps.adminIdentities,
      },
      async stop() {
        await Promise.all([idps.google.close(), idps.apple.close()]);
      },
    };
  },

  async billing({ plan }) {
    const { startBillingProvider } = await import('./boot-stack-services');
    const billing = await startBillingProvider({
      apiOrigin: plan.apiOrigin,
      port: plan.ports.billing,
      dataDir: plan.dataDir,
    });
    return {
      value: {
        origin: billing.server.url,
        webhookSecret: billing.webhookSecret,
      },
      stop: () => billing.server.close(),
    };
  },

  async server(context) {
    return startServerService(context);
  },

  async population(context) {
    const { plan } = context;
    const workers = plan.options.syntheticPopulationWorkers;
    if (workers === 0) return null;
    const [
      { startSyntheticPopulationSidecars, syntheticPopulationStackSecrets },
      { stopChild },
      server,
    ] = await Promise.all([
      import('./synthetic-population-sidecars'),
      import('./start-web'),
      required(context, 'server'),
      ...(plan.webOrigin === null
        ? []
        : [context.need('web').catch(() => null)]),
    ]);
    const token = syntheticPopulationStackSecrets(plan.dataDir)[
      'POPULATION_WORKER_TOKEN'
    ];
    if (token === undefined) throw new Error('population: no worker token');
    const children: ChildProcess[] = [];
    const stop = async (): Promise<void> => {
      await Promise.all(children.map(stopChild));
    };
    try {
      await startSyntheticPopulationSidecars({
        repoRoot: context.repoRoot,
        origin: server.apiOrigin,
        count: workers,
        token,
        ports: plan.ports.population,
        track: (child) => children.push(child),
      });
    } catch (error) {
      await stop();
      throw error;
    }
    return { value: { workers }, children, stop };
  },

  web: createWebStarter(),
};

export function startService<K extends ServiceName>(
  name: K,
  context: ServiceContext
): Promise<RunningService<StackServices[K]> | null> {
  const service: Service<K> = DEV_SERVICES[name];
  return service(context);
}

async function loadServerInputs(context: ServiceContext) {
  const [
    bootInfra,
    bootStackServices,
    loadBalancer,
    localAdmin,
    populationSidecars,
    freePort,
    postgres,
    openai,
    s3,
    observability,
    idp,
    billing,
  ] = await Promise.all([
    import('./boot-infra'),
    import('./boot-stack-services'),
    import('./load-balancer'),
    import('./local-admin-env'),
    import('./synthetic-population-sidecars'),
    import('./free-port'),
    required(context, 'postgres'),
    required(context, 'openai'),
    context.need('s3'),
    context.need('observability'),
    required(context, 'idp'),
    required(context, 'billing'),
  ]);
  return {
    bootInfra,
    bootStackServices,
    loadBalancer,
    localAdmin,
    populationSidecars,
    freePort,
    postgres,
    openai,
    s3,
    observability,
    idp,
    billing,
  };
}

async function startServerService(
  context: ServiceContext
): Promise<RunningService<StackServices['server']>> {
  const { plan } = context;
  const deps = await loadServerInputs(context);
  const { startLoadBalancer } = deps.loadBalancer;
  let balancer: ReturnType<typeof startLoadBalancer> | null = null;
  const tier = await deps.bootStackServices
    .startApiTier({
      dataDir: plan.dataDir,
      options: plan.options,
      apiOrigin: plan.apiOrigin,
      idpEnv: {
        ...deps.idp.apiEnv,
        ...(await deps.localAdmin.localAdminEnv(
          deps.postgres.databaseUrl,
          deps.idp.adminIdentities
        )),
      },
      billing: deps.billing,
      webOrigin: plan.webOrigin,
      infraEnv: deps.bootInfra.infraEnv({
        databaseUrl: deps.postgres.databaseUrl,
        openAiUrl: deps.openai.url,
        gitHubUrl: null,
        s3Endpoint: deps.s3?.endpoint ?? null,
        observability: deps.observability,
      }),
      syntheticPopulationSecrets:
        deps.populationSidecars.syntheticPopulationStackSecrets(plan.dataDir),
      ports: plan.ports.apiNodes,
      onSpawned(backends) {
        balancer = startLoadBalancer({ port: plan.ports.api, backends });
      },
    })
    .catch(async (error: unknown) => {
      await balancer?.stop();
      throw error;
    });
  const activeBalancer =
    balancer ??
    startLoadBalancer({ port: plan.ports.api, backends: tier.backends });
  await deps.freePort.waitForHttp(`${activeBalancer.origin}/api/health`);
  return {
    value: { apiOrigin: activeBalancer.origin, nodes: tier.backends },
    children: tier.children,
    async stop() {
      await Promise.all(tier.children.map(deps.bootStackServices.stopChild));
      await activeBalancer.stop();
    },
  };
}
