type Confinement = {
  readonly packages: readonly string[];
  readonly why: string;
};

const DENIED: ReadonlyMap<string, string> = new Map([
  ['uuid', 'mints ids from entropy; inject createId (@pkgs/uuid-shared-ts)'],
  ['nanoid', 'mints ids from entropy; inject createId (@pkgs/uuid-shared-ts)'],
  ['ulid', 'mints ids from the clock and entropy; inject createId'],
  ['cuid', 'mints ids from the clock and entropy; inject createId'],
  ['@paralleldrive/cuid2', 'mints ids from entropy; inject createId'],
  ['short-uuid', 'mints ids from entropy; inject createId'],
  ['shortid', 'mints ids from entropy; inject createId'],
  ['uniqid', 'mints ids from the clock; inject createId'],
  ['ksuid', 'mints ids from the clock and entropy; inject createId'],
  [
    'moment',
    'defaults to the wall clock and the local time zone; take an instant and format with an explicit zone',
  ],
  [
    'moment-timezone',
    'defaults to the wall clock and the local time zone; take an instant and format with an explicit zone',
  ],
  [
    'dayjs',
    'defaults to the wall clock and the local time zone; take an instant and format with an explicit zone',
  ],
  [
    'luxon',
    'defaults to the wall clock and the local time zone; take an instant and format with an explicit zone',
  ],
  ['date-fns', 'local-time defaults; use UTC arithmetic on explicit instants'],
  [
    'date-fns-tz',
    'local-time defaults; use UTC arithmetic on explicit instants',
  ],
  [
    'lodash',
    'ships random, uniqueId, now and debounce; use the standard library',
  ],
  [
    '@faker-js/faker',
    'unseeded entropy; use a seeded generator from @pkgs/uuid-shared-ts',
  ],
  [
    'faker',
    'unseeded entropy; use a seeded generator from @pkgs/uuid-shared-ts',
  ],
  [
    'chance',
    'unseeded entropy; use a seeded generator from @pkgs/uuid-shared-ts',
  ],
  [
    'axios',
    'opens its own sockets; inject an HttpClient (@pkgs/http-client-shared-ts)',
  ],
  [
    'node-fetch',
    'opens its own sockets; inject an HttpClient (@pkgs/http-client-shared-ts)',
  ],
  [
    'got',
    'opens its own sockets; inject an HttpClient (@pkgs/http-client-shared-ts)',
  ],
  [
    'ky',
    'opens its own sockets; inject an HttpClient (@pkgs/http-client-shared-ts)',
  ],
  [
    'undici',
    'opens its own sockets; inject an HttpClient (@pkgs/http-client-shared-ts)',
  ],
  ['ws', 'opens its own sockets; use the room transport ports'],
]);

const CONFINED: ReadonlyMap<string, Confinement> = new Map([
  [
    'jose',
    {
      packages: ['pkgs/auth-inhouse-server-ts', 'pkgs/billing-store-server-ts'],
      why: 'signs and verifies with the wall clock unless given the instant; every call there passes it explicitly',
    },
  ],
  [
    'stripe',
    {
      packages: [
        'pkgs/billing-stripe-server-ts',
        'pkgs/billing-stripe-shared-ts',
        'pkgs/billing-stripe-harness-ts',
        'libs/billing-harness-ts',
        'libs/harness-ts',
      ],
      why: 'mints idempotency keys and reads the clock; reached only through the billing provider port',
    },
  ],
  [
    'pg',
    {
      packages: ['pkgs/sql-client-postgres-server-ts'],
      why: 'the Postgres driver; reached only through the SqlClient port',
    },
  ],
  [
    'better-sqlite3',
    {
      packages: [
        'pkgs/sql-client-sqlite-root-server-ts',
        'pkgs/sql-client-root-harness-ts',
      ],
      why: 'the SQLite driver; reached only through the SqlClient port',
    },
  ],
  [
    '@aws-sdk/client-s3',
    {
      packages: [
        'pkgs/object-store-s3-server-ts',
        'pkgs/object-store-s3-shared-ts',
        'libs/infra-server-ts',
        'libs/secrets-server-ts',
      ],
      why: 'signs requests with the wall clock; reached only through the ObjectStore port or infrastructure tooling',
    },
  ],
]);

type Manifest = {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
};

export function dependencyViolations(
  pkg: string,
  manifest: Manifest
): readonly string[] {
  const names = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
  ]);
  const messages: string[] = [];
  for (const name of [...names].sort()) {
    const denied = DENIED.get(name);
    if (denied !== undefined)
      messages.push(
        `package.json depends on ${name}, which ${denied}. Third-party code that reads time, entropy or sockets by itself breaks replay.`
      );
    const confined = CONFINED.get(name);
    if (confined !== undefined && !confined.packages.includes(pkg))
      messages.push(
        `package.json depends on ${name}, which ${confined.why}; only ${confined.packages.join(', ')} may depend on it.`
      );
  }
  return messages;
}
