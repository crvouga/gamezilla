import { databaseUrlFor } from '@pkgs/postgres-local-shared-ts/ports';
import type { ServiceContext } from './dev-services';
import type { StackManifest } from './manifest';
import type { StackPlan } from './stack-plan';
import type { ServiceName, StackServices } from './stack-services';

export type DevelopmentServices = {
  readonly [K in keyof StackServices]: StackServices[K] | null;
};

async function readOrUnavailable<K extends ServiceName>(
  name: K,
  need: ServiceContext['need'],
  unavailable: (name: ServiceName, error: unknown) => void
): Promise<StackServices[K] | null> {
  try {
    return await need(name);
  } catch (error) {
    unavailable(name, error);
    return null;
  }
}

export type ReadDevelopmentServicesOptions = {
  readonly includePopulation?: boolean;
};

export async function readDevelopmentServices(
  need: ServiceContext['need'],
  unavailable: (name: keyof StackServices, error: unknown) => void,
  options: ReadDevelopmentServicesOptions = {}
): Promise<DevelopmentServices> {
  const read = <K extends ServiceName>(name: K) =>
    readOrUnavailable(name, need, unavailable);
  const [
    postgres,
    openai,
    s3,
    observability,
    idp,
    billing,
    server,
    population,
    web,
  ] = await Promise.all([
    read('postgres'),
    read('openai'),
    read('s3'),
    read('observability'),
    read('idp'),
    read('billing'),
    read('server'),
    options.includePopulation === false
      ? Promise.resolve(null)
      : read('population'),
    read('web'),
  ]);
  return {
    postgres,
    openai,
    s3,
    observability,
    idp,
    billing,
    server,
    population,
    web,
  };
}

function loopbackOrigin(port: number): string {
  return `http://127.0.0.1:${String(port)}`;
}

function apiFields(
  plan: StackPlan,
  services: DevelopmentServices
): Pick<StackManifest, 'apiOrigin' | 'apiNodes'> {
  return {
    apiOrigin: services.server?.apiOrigin ?? plan.apiOrigin,
    apiNodes: services.server?.nodes ?? [],
  };
}

function idpOrigins(
  plan: StackPlan,
  services: DevelopmentServices
): StackManifest['idpOrigins'] {
  return {
    google: services.idp?.google ?? loopbackOrigin(plan.ports.google),
    apple: services.idp?.apple ?? loopbackOrigin(plan.ports.apple),
  };
}

function observabilityFields(
  services: DevelopmentServices
): Pick<
  StackManifest,
  | 'observabilityCollectorUrl'
  | 'observabilityTraceDir'
  | 'observabilityTempoUrl'
  | 'observabilityGrafanaUrl'
> {
  return {
    observabilityCollectorUrl: services.observability?.collectorUrl ?? null,
    observabilityTraceDir: services.observability?.traceDir ?? null,
    observabilityTempoUrl: services.observability?.tempoUrl ?? null,
    observabilityGrafanaUrl: services.observability?.grafanaUrl ?? null,
  };
}

export function developmentManifest(
  plan: StackPlan,
  services: DevelopmentServices,
  startedAtMs: number
): StackManifest {
  return {
    instanceId: plan.options.instanceId,
    startedAtMs,
    ...apiFields(plan, services),
    webOrigin: services.web?.origin ?? '',
    idpOrigins: idpOrigins(plan, services),
    billingOrigin:
      services.billing?.origin ?? loopbackOrigin(plan.ports.billing),
    databaseUrl:
      services.postgres?.databaseUrl ?? databaseUrlFor(plan.ports.postgres),
    s3Endpoint: services.s3?.endpoint ?? null,
    ...observabilityFields(services),
    dataDir: plan.dataDir,
  };
}
