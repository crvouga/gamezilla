function pathSegments(file: string): string[] {
  return file.split(/[\\/]/);
}

export function owningPackagePath(file: string): string {
  return pathSegments(file).slice(0, 2).join('/');
}

const VALUE_RUNTIME_FLAGS: ReadonlySet<string> = new Set([
  '--tsconfig-override',
  '--conditions',
  '--preload',
  '--timeout',
]);

const INLINE_RUNTIME_FLAG =
  /^--(?:conditions|preload|timeout|parallel|tsconfig-override)=/;

function missingFlagValue(flag: string): Error {
  return new Error(`Missing runtime flag value: ${flag}`);
}

function runtimeFlags(tokens: readonly string[]): string[] {
  const runtime: string[] = [];
  let flagAwaitingValue: string | null = null;
  for (const token of tokens.slice(2)) {
    if (flagAwaitingValue !== null) {
      if (token === '' || token.startsWith('-'))
        throw missingFlagValue(flagAwaitingValue);
      runtime.push(flagAwaitingValue, token);
      flagAwaitingValue = null;
    } else if (INLINE_RUNTIME_FLAG.test(token) || token === '--parallel') {
      runtime.push(token);
    } else if (VALUE_RUNTIME_FLAGS.has(token)) {
      flagAwaitingValue = token;
    }
  }
  if (flagAwaitingValue !== null) throw missingFlagValue(flagAwaitingValue);
  return runtime;
}

function clampTimeoutValue(raw: string, minTimeoutMs: number): string {
  const parsed = Number.parseInt(raw, 10);
  const clamped =
    Number.isFinite(parsed) && parsed > minTimeoutMs ? parsed : minTimeoutMs;
  return String(clamped);
}

function applyMinTimeout(
  flags: readonly string[],
  minTimeoutMs: number | undefined
): string[] {
  if (minTimeoutMs === undefined) return [...flags];
  const updated: string[] = [];
  let found = false;
  let awaitingTimeout = false;
  for (const flag of flags) {
    if (awaitingTimeout) {
      updated.push(clampTimeoutValue(flag, minTimeoutMs));
      awaitingTimeout = false;
    } else if (flag === '--timeout') {
      found = true;
      awaitingTimeout = true;
      updated.push(flag);
    } else if (flag.startsWith('--timeout=')) {
      found = true;
      const value = flag.slice('--timeout='.length);
      updated.push(`--timeout=${clampTimeoutValue(value, minTimeoutMs)}`);
    } else {
      updated.push(flag);
    }
  }
  if (!found) updated.push('--timeout', String(minTimeoutMs));
  return updated;
}

export type TestFileCommandOptions = {
  readonly minTimeoutMs?: number;
};

export function testFileCommand(
  file: string,
  script: string,
  options?: TestFileCommandOptions
): {
  readonly packagePath: string;
  readonly argv: readonly string[];
} {
  const [tier, name, ...path] = pathSegments(file);
  if (!['pkgs', 'libs'].includes(tier ?? '') || !name || path.length === 0)
    throw new Error(`Test has no owning package: ${file}`);
  const tokens = script.trim().split(/\s+/);
  if (tokens[0] !== 'bun' || tokens[1] !== 'test')
    throw new Error(`Package test task must use bun test: ${script}`);
  const flags = applyMinTimeout(runtimeFlags(tokens), options?.minTimeoutMs);
  return {
    packagePath: `${tier}/${name}`,
    argv: ['test', ...flags, `./${path.join('/')}`],
  };
}
