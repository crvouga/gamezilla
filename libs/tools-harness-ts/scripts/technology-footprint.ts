export type FootprintPolicy = {
  readonly limits: { readonly installedPackageMegabytes: number };
  readonly sourceExceptions: Readonly<Record<string, string>>;
  readonly tools: Readonly<Record<string, string>>;
  readonly databaseClients: Readonly<Record<string, string>>;
  readonly tofuProviders: Readonly<Record<string, string>>;
  readonly workerBindings: Readonly<Record<string, string>>;
  readonly heavyPackages: Readonly<Record<string, string>>;
};

export type FootprintFacts = {
  readonly files: readonly string[];
  readonly miseTools: readonly string[];
  readonly workflows: readonly {
    readonly path: string;
    readonly text: string;
  }[];
  readonly tofuSources: readonly string[];
  readonly workerTables: readonly {
    readonly path: string;
    readonly table: string;
  }[];
  readonly dependencies: readonly {
    readonly dir: string;
    readonly names: readonly string[];
  }[];
  readonly installedMegabytes: ReadonlyMap<string, number> | null;
};

export const FOREIGN_SOURCE =
  /\.(?:py|rb|go|rs|java|kt|kts|php|pl|lua|c|cc|cpp|cxx|h|hpp|cs|scala|dart|zig|ex|exs|clj|groovy|gradle|jl|hs|ml|mm)$/;

export const FOREIGN_MANIFEST =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|pnpm-workspace\.yaml|Pipfile(?:\.lock)?|requirements[\w.-]*\.txt|pyproject\.toml|poetry\.lock|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|Gemfile(?:\.lock)?|composer\.json|build\.gradle(?:\.kts)?|pom\.xml|Dockerfile[\w.-]*|docker-compose[\w.-]*\.ya?ml|\.python-version|\.ruby-version|\.nvmrc)$/;

export const FOREIGN_DATABASE_CLIENTS: readonly string[] = [
  'redis',
  'ioredis',
  '@redis/client',
  'mongodb',
  'mongoose',
  'mysql',
  'mysql2',
  '@libsql/client',
  '@neondatabase/serverless',
  '@planetscale/database',
  '@prisma/client',
  'drizzle-orm',
  'knex',
  'typeorm',
  'sequelize',
  'kysely',
  '@supabase/supabase-js',
  'firebase',
  'firebase-admin',
  '@aws-sdk/client-dynamodb',
  '@elastic/elasticsearch',
  'kafkajs',
  'amqplib',
  'nats',
  'bullmq',
  'pg-boss',
  'neo4j-driver',
  'cassandra-driver',
];

const FOREIGN_WORKFLOW_COMMAND =
  /\b(?:python3?|pip3?|pipx(?!:)|npm|npx|pnpm|yarn|docker|docker-compose|podman|setup-python|setup-node|setup-java|setup-go|setup-dotnet|setup-ruby|setup-uv|ruby|cargo|rustc|mvn|gradle)\b/;

const AGENT_TOOLING =
  /^\.(?:agents|claude|codex|gemini|cursor|windsurf|github\/prompts|opencode)\//;

function matchesPattern(name: string, pattern: string): boolean {
  return pattern.endsWith('*')
    ? name.startsWith(pattern.slice(0, -1))
    : name === pattern;
}

function allowedBy(
  allowed: Readonly<Record<string, string>>,
  name: string
): boolean {
  return Object.keys(allowed).some((pattern) => matchesPattern(name, pattern));
}

function sourceViolations(
  files: readonly string[],
  policy: FootprintPolicy
): string[] {
  const out: string[] = [];
  for (const file of files) {
    if (AGENT_TOOLING.test(file) || file in policy.sourceExceptions) continue;
    if (FOREIGN_SOURCE.test(file))
      out.push(
        `${file}: a language outside the TypeScript, Swift and shell stack. Write it in TypeScript, or list the file in sourceExceptions with the reason no TypeScript can do the job.`
      );
    else if (FOREIGN_MANIFEST.test(file))
      out.push(
        `${file}: another package manager, runtime or container file. Bun is the only package manager, and nothing runs in a container.`
      );
  }
  return out;
}

function toolViolations(
  tools: readonly string[],
  policy: FootprintPolicy
): string[] {
  return tools
    .filter((tool) => !(tool in policy.tools))
    .map(
      (tool) =>
        `mise.toml: tool "${tool}" is not in the footprint policy. Every tool is installation, cache and maintenance cost for every agent; list it under tools with the reason TypeScript and Bun cannot do the job.`
    );
}

function workflowViolations(workflows: FootprintFacts['workflows']): string[] {
  const out: string[] = [];
  for (const { path, text } of workflows) {
    text.split('\n').forEach((line, index) => {
      const input =
        path === '.github/workflows/mobile.yml' ||
        path === '.github/actions/mobile-prepare/action.yml'
          ? line.replace(/\.gradle\b|gradle-wrapper\.properties/g, '')
          : line;
      const found = FOREIGN_WORKFLOW_COMMAND.exec(input);
      if (found !== null)
        out.push(
          `${path}:${String(index + 1)}: "${found[0]}" is another runtime or package manager. Workflows run Bun scripts and the tools pinned in mise.toml.`
        );
    });
  }
  return out;
}

function infrastructureViolations(
  facts: FootprintFacts,
  policy: FootprintPolicy
): string[] {
  const providers = facts.tofuSources
    .filter((source) => !(source in policy.tofuProviders))
    .map(
      (source) =>
        `OpenTofu provider "${source}" is a new infrastructure service. List it under tofuProviders with the reason an existing service cannot host it.`
    );
  const bindings = facts.workerTables
    .filter(({ table }) => !(table in policy.workerBindings))
    .map(
      ({ path, table }) =>
        `${path}: Worker binding "${table}" is a new infrastructure service. List it under workerBindings with the reason Postgres, SQLite or Durable Objects cannot do the job.`
    );
  return [...providers, ...bindings];
}

function dependencyViolations(
  facts: FootprintFacts,
  policy: FootprintPolicy
): string[] {
  const out: string[] = [];
  for (const { dir, names } of facts.dependencies)
    for (const name of names)
      if (
        FOREIGN_DATABASE_CLIENTS.includes(name) &&
        !(name in policy.databaseClients)
      )
        out.push(
          `${dir}/package.json: "${name}" is another database or queue client. Postgres, SQLite and Durable Objects are the stores; list it under databaseClients only with the reason none of them can do the job.`
        );
  if (facts.installedMegabytes === null) return out;
  const limit = policy.limits.installedPackageMegabytes;
  for (const [name, megabytes] of facts.installedMegabytes)
    if (megabytes > limit && !allowedBy(policy.heavyPackages, name))
      out.push(
        `${name} installs ${megabytes.toFixed(0)} MB, over the ${String(limit)} MB package budget. Every agent downloads and unpacks it on every install. Pick a lighter package, or list it under heavyPackages with the reason.`
      );
  return out;
}

export function footprintViolations(
  facts: FootprintFacts,
  policy: FootprintPolicy
): string[] {
  return [
    ...sourceViolations(facts.files, policy),
    ...toolViolations(facts.miseTools, policy),
    ...workflowViolations(facts.workflows),
    ...infrastructureViolations(facts, policy),
    ...dependencyViolations(facts, policy),
  ];
}

export function staleExceptions(
  facts: FootprintFacts,
  policy: FootprintPolicy
): string[] {
  const files = new Set(facts.files);
  return [
    ...Object.keys(policy.sourceExceptions)
      .filter((path) => !files.has(path))
      .map(
        (path) =>
          `sourceExceptions: "${path}" no longer exists; remove the entry.`
      ),
    ...Object.keys(policy.tools)
      .filter((tool) => !facts.miseTools.includes(tool))
      .map(
        (tool) =>
          `tools: "${tool}" is no longer in mise.toml; remove the entry.`
      ),
  ];
}
