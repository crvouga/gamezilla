// @io-wall-ok environment
export const PROFILE_ENV = 'VERIFY_PROFILE';

export type VerifyProfileName = 'release' | 'nightly';

export type VerifyProfile = {
  readonly name: VerifyProfileName;
  readonly env: Readonly<Record<string, string>>;
  readonly reports: boolean;
  readonly taskBudgetScale: number;
  readonly deadlineSeconds: {
    readonly ci: number;
    readonly local: number;
  } | null;
  readonly continueAfterFailure: boolean;
};

export const NIGHTLY_JOB_MINUTES = 45;
const SHARD_DEADLINE_SECONDS = 2280;

const PROFILES: Readonly<Record<VerifyProfileName, VerifyProfile>> = {
  release: {
    name: 'release',
    env: {},
    reports: false,
    taskBudgetScale: 1,
    deadlineSeconds: null,
    continueAfterFailure: false,
  },
  nightly: {
    name: 'nightly',
    env: {
      QUINT_REPLAY_TRACES: 'all',
      PBT_NUM_RUNS: '200',
      HARNESS_FUZZ_SEEDS: '2',
    },
    reports: true,
    taskBudgetScale: 4,
    deadlineSeconds: { ci: 32 * 60, local: 21_600 },
    continueAfterFailure: true,
  },
};

export type NightlySuite = {
  readonly summary: string;
  readonly tasks: readonly string[];
  readonly deadlineSeconds: number;
  readonly shards: number;
  readonly nightlyScope: 'whole' | 'rotating';
};

const STORYBOOK_MCP_TEST = '@pkgs/ui-root-harness-ts#storybook:mcp:test';

export const NIGHTLY_SUITES = {
  random: {
    summary:
      'Randomized hunting: fresh-seed property runs and the determinism fuzz',
    tasks: ['//#task:test:pbt:random', '@apps/product-ts#test:fuzz'],
    deadlineSeconds: SHARD_DEADLINE_SECONDS,
    shards: 4,
    nightlyScope: 'whole',
  },
  browser: {
    summary:
      'Every spec suite in real browsers against a booted localhost stack, four rotating partitions a night',
    tasks: ['@apps/product-ts#test:stack'],
    deadlineSeconds: SHARD_DEADLINE_SECONDS,
    shards: 4,
    nightlyScope: 'rotating',
  },
  visual: {
    summary: 'Every Storybook story rendered and tested in a real browser',
    tasks: ['@pkgs/ui-root-harness-ts#storybook:partition', STORYBOOK_MCP_TEST],
    deadlineSeconds: SHARD_DEADLINE_SECONDS,
    shards: 8,
    nightlyScope: 'whole',
  },
  coverage: {
    summary:
      'Unit coverage, scripted mutants and workspace architecture reports',
    tasks: [
      '//#task:verify:coverage',
      '//#task:deps:cycles',
      '//#task:deps:unused',
      '@pkgs/db-indexes-root-shared-ts#mutants',
      '@pkgs/sync-engine-harness-ts#mutation-evidence',
      '@pkgs/sync-engine-harness-ts#formal-nightly',
      '@pkgs/room-formal-harness-ts#formal-nightly',
      '@libs/billing-harness-ts#formal-nightly',
      '@pkgs/db-schema-root-harness-ts#formal-nightly',
      '@pkgs/db-indexes-formal-harness-ts#formal-nightly',
    ],
    deadlineSeconds: SHARD_DEADLINE_SECONDS,
    shards: 2,
    nightlyScope: 'whole',
  },
  performance: {
    summary: 'Hot-path benchmarks and the production Lighthouse audit',
    tasks: [
      '@pkgs/room-root-harness-ts#bench',
      '@pkgs/room-formal-harness-ts#bench',
      '@pkgs/sync-engine-harness-ts#bench',
      '@libs/pong-harness-ts#bench',
      '@pkgs/sql-root-shared-ts#perf',
      '@apps/product-ts#lighthouse',
    ],
    deadlineSeconds: 1800,
    shards: 1,
    nightlyScope: 'whole',
  },
} as const satisfies Readonly<Record<string, NightlySuite>>;

export type NightlySuiteName = keyof typeof NIGHTLY_SUITES;

const GATE_AGGREGATOR = 'verify';
const NIGHTLY_AGGREGATOR = 'verify-nightly';

function isProfileName(value: string): value is VerifyProfileName {
  return Object.hasOwn(PROFILES, value);
}

function isSuiteName(value: string): value is NightlySuiteName {
  return Object.hasOwn(NIGHTLY_SUITES, value);
}

export function activeProfile(
  env: NodeJS.ProcessEnv = process.env
): VerifyProfile {
  const name = env[PROFILE_ENV]?.trim() ?? '';
  if (name === '') return PROFILES.release;
  if (!isProfileName(name))
    throw new Error(
      `${PROFILE_ENV}=${name} is not a verification profile (${Object.keys(PROFILES).join(', ')})`
    );
  return PROFILES[name];
}

function coverageTasksForShard(shard: string | undefined): readonly string[] {
  if (!shard) return NIGHTLY_SUITES.coverage.tasks;
  if (shard === '1/2')
    return NIGHTLY_SUITES.coverage.tasks.filter((task) =>
      task.endsWith('#formal-nightly')
    );
  if (shard === '2/2')
    return NIGHTLY_SUITES.coverage.tasks.filter(
      (task) => !task.endsWith('#formal-nightly')
    );
  throw new Error(`Unexpected coverage shard: ${shard}`);
}

export function verifyAggregatorTasks(
  arg: string,
  gateTasks: readonly string[],
  storybookShard?: string,
  nightlyShard?: string
): readonly string[] | null {
  if (arg === GATE_AGGREGATOR) return gateTasks;
  if (arg === NIGHTLY_AGGREGATOR)
    return [
      ...gateTasks,
      ...Object.values(NIGHTLY_SUITES).flatMap((suite) => suite.tasks),
    ];
  if (!arg.startsWith(`${NIGHTLY_AGGREGATOR}:`)) return null;
  const suite = arg.slice(NIGHTLY_AGGREGATOR.length + 1);
  if (!isSuiteName(suite))
    throw new Error(
      `${arg} is not a nightly suite (${Object.keys(NIGHTLY_SUITES).join(', ')})`
    );
  if (suite === 'visual' && storybookShard && !storybookShard.startsWith('1/'))
    return NIGHTLY_SUITES.visual.tasks.filter(
      (task) => task !== STORYBOOK_MCP_TEST
    );
  if (suite === 'coverage') return coverageTasksForShard(nightlyShard);
  return NIGHTLY_SUITES[suite].tasks;
}

export function localVerifyArgs(
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env
): string[] {
  if (activeProfile(env).name !== 'nightly') return [GATE_AGGREGATOR, ...args];
  const groups = args.filter((arg) => arg === 'gate' || isSuiteName(arg));
  const rest = args.filter((arg) => !groups.includes(arg));
  if (groups.length === 0) return [NIGHTLY_AGGREGATOR, ...rest];
  return [
    ...groups.map((group) =>
      group === 'gate' ? GATE_AGGREGATOR : `${NIGHTLY_AGGREGATOR}:${group}`
    ),
    ...rest,
  ];
}

function suiteOfAggregator(arg: string): NightlySuite | null {
  if (!arg.startsWith(`${NIGHTLY_AGGREGATOR}:`)) return null;
  const suite = arg.slice(NIGHTLY_AGGREGATOR.length + 1);
  return isSuiteName(suite) ? NIGHTLY_SUITES[suite] : null;
}

export function suiteDeadlineSeconds(args: readonly string[]): number | null {
  const deadlines = args.flatMap((arg) => {
    const suite = suiteOfAggregator(arg);
    return suite === null ? [] : [suite.deadlineSeconds];
  });
  return deadlines.length === 0 ? null : Math.max(...deadlines);
}

export function suiteTaskBudgetSeconds(taskId: string): number | null {
  const suite = Object.values<NightlySuite>(NIGHTLY_SUITES).find((candidate) =>
    candidate.tasks.includes(taskId)
  );
  return suite?.deadlineSeconds ?? null;
}

export function applyProfileEnv(env: NodeJS.ProcessEnv): void {
  for (const [name, value] of Object.entries(activeProfile(env).env))
    if ((env[name]?.trim() ?? '') === '') env[name] = value;
}

export function profileDeadlineSeconds(
  env: NodeJS.ProcessEnv,
  ci: boolean
): number | null {
  const deadline = activeProfile(env).deadlineSeconds;
  if (deadline === null) return null;
  return ci ? deadline.ci : deadline.local;
}

export function profileBudgetSeconds(
  seconds: number,
  env: NodeJS.ProcessEnv = process.env
): number {
  return seconds * activeProfile(env).taskBudgetScale;
}

export function profileManifest(env: NodeJS.ProcessEnv): {
  readonly profile: VerifyProfileName;
  readonly env: Readonly<Record<string, string>>;
  readonly reproduce: string;
} {
  const profile = activeProfile(env);
  const depth = Object.fromEntries(
    Object.keys(profile.env).map((name) => [name, env[name] ?? ''])
  );
  const assignments = Object.entries(depth)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');
  return {
    profile: profile.name,
    env: depth,
    reproduce:
      profile.name === 'nightly'
        ? `${assignments} bun verify-nightly`
        : 'bun verify',
  };
}
