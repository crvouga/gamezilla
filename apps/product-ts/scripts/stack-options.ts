// @io-wall-ok random

export type IdpStateMode = 'memory' | 'instance' | 'path';
export type ObservabilityBackend = 'native' | 'lgtm' | 'off';

export type StackOptions = {
  readonly instanceId: string;
  readonly apiNodes: number;
  readonly syntheticPopulationWorkers: number;
  readonly skipLocalSeed: boolean;
  readonly withS3: boolean;
  readonly observabilityBackend: ObservabilityBackend;
  readonly withWeb: boolean;
  readonly webPort: number | null;
  readonly frozenWeb: boolean;
  readonly testHooks: boolean;
  readonly keepData: boolean;
  readonly productionDatabase: boolean;
  readonly edgeLatencyMs: number;
  readonly idpStateMode: IdpStateMode;
  readonly idpStatePath: string | null;
};

function flag(argv: readonly string[], name: string): boolean {
  return argv.includes(`--${name}`);
}

function value(argv: readonly string[], name: string): string | null {
  const prefix = `--${name}=`;
  const hit = argv.find((arg) => arg.startsWith(prefix));
  if (hit !== undefined) return hit.slice(prefix.length);
  const at = argv.indexOf(`--${name}`);
  const next = at >= 0 ? argv[at + 1] : undefined;
  return next !== undefined && !next.startsWith('--') ? next : null;
}

function defaultInstanceId(): string {
  return `stack-${crypto.randomUUID().slice(0, 8)}`;
}

function parseIdpState(argv: readonly string[]): {
  readonly mode: IdpStateMode;
  readonly path: string | null;
} {
  const raw = value(argv, 'idp-state') ?? 'memory';
  if (raw !== 'memory' && raw !== 'instance' && raw !== 'path') {
    throw new Error(
      `--idp-state must be memory, instance or path (got '${raw}')`
    );
  }
  const path = value(argv, 'idp-state-path');
  if (raw === 'path' && path === null) {
    throw new Error('--idp-state path requires --idp-state-path <file>');
  }
  if (raw !== 'path' && path !== null) {
    throw new Error(
      `--idp-state-path is only valid with --idp-state path (got --idp-state ${raw})`
    );
  }
  return { mode: raw, path };
}

function parseEdgeLatency(argv: readonly string[]): number {
  const raw = value(argv, 'edge-latency-ms') ?? '0';
  const ms = Number(raw);
  if (!Number.isInteger(ms) || ms < 0 || ms > 2_000)
    throw new Error(
      `--edge-latency-ms must be a whole number of milliseconds from 0 to 2000 (got '${raw}')`
    );
  return ms;
}

function parseWebPort(argv: readonly string[]): number | null {
  const raw = value(argv, 'web-port');
  if (raw === null) return null;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`--web-port must be a TCP port (got '${raw}')`);
  }
  return port;
}

function parseObservabilityBackend(
  argv: readonly string[]
): ObservabilityBackend {
  if (flag(argv, 'no-observability')) return 'off';
  const backend = value(argv, 'observability') ?? 'native';
  if (backend !== 'native' && backend !== 'lgtm' && backend !== 'off') {
    throw new Error(
      `--observability must be native, lgtm or off (got '${backend}')`
    );
  }
  return backend;
}

function parseApiNodes(argv: readonly string[]): number {
  const nodes = Number(value(argv, 'api-nodes') ?? '2');
  return Number.isFinite(nodes) && nodes > 0 ? Math.floor(nodes) : 2;
}

function parseSyntheticPopulationWorkers(argv: readonly string[]): number {
  const workers = Number(value(argv, 'synthetic-population-workers') ?? '1');
  if (!Number.isInteger(workers) || workers < 0 || workers > 8)
    throw new Error(
      '--synthetic-population-workers must be an integer between 0 and 8'
    );
  return workers;
}

function assertWebPortNeedsWeb(webPort: number | null, withWeb: boolean): void {
  if (webPort !== null && !withWeb) {
    throw new Error('--web-port requires the web app (omit --no-web)');
  }
}

export function parseStackOptions(argv: readonly string[]): StackOptions {
  const apiNodes = parseApiNodes(argv);
  const idpState = parseIdpState(argv);
  const withWeb = !flag(argv, 'no-web');
  const webPort = parseWebPort(argv);
  const syntheticPopulationWorkers = parseSyntheticPopulationWorkers(argv);
  assertWebPortNeedsWeb(webPort, withWeb);
  return {
    instanceId: value(argv, 'instance') ?? defaultInstanceId(),
    apiNodes,
    syntheticPopulationWorkers,
    skipLocalSeed: flag(argv, 'no-local-seed'),
    withS3: !flag(argv, 'no-s3'),
    observabilityBackend: parseObservabilityBackend(argv),
    withWeb,
    webPort,
    frozenWeb: flag(argv, 'frozen-web'),
    testHooks: flag(argv, 'test-hooks'),
    keepData: flag(argv, 'keep-data'),
    productionDatabase: flag(argv, 'production-database'),
    edgeLatencyMs: parseEdgeLatency(argv),
    idpStateMode: idpState.mode,
    idpStatePath: idpState.path,
  };
}
