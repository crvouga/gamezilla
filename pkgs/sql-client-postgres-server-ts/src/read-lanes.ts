import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

const READ_HEAD = /^\s*(select|with)\b/i;
const LOCKS_OR_WRITES =
  /\b(insert|update|delete|merge|for\s+(key\s+)?share|nextval|setval|set_config|pg_(try_)?advisory\w*)\b/i;

function isPlainRead(statement: string): boolean {
  return READ_HEAD.test(statement) && !LOCKS_OR_WRITES.test(statement);
}

type Lane = {
  readonly client: () => Promise<SqlClient> | SqlClient;
  inFlight: number;
};

type ReadLanesArgs = {
  readonly primary: PostgresSqlClient;
  readonly openLane: () => Promise<SqlClient>;
  readonly connections: number;
};

function createLanes(args: ReadLanesArgs) {
  const { primary, openLane, connections } = args;
  const first: Lane = { client: () => primary, inFlight: 0 };
  const lanes: Lane[] = [first];
  const opened: Promise<SqlClient>[] = [];

  const open = (): Lane => {
    const client = openLane().catch(() => primary);
    const lane: Lane = { client: () => client, inFlight: 0 };
    opened.push(client);
    lanes.push(lane);
    return lane;
  };

  const pick = (): Lane => {
    const idle = lanes.find((lane) => lane.inFlight === 0);
    if (idle !== undefined) return idle;
    if (lanes.length < connections) return open();
    return lanes.reduce(
      (least, lane) => (lane.inFlight < least.inFlight ? lane : least),
      first
    );
  };

  const disconnect = async (): Promise<void> => {
    const extra = await Promise.all(opened);
    await Promise.all(
      [primary, ...extra.filter((client) => client !== primary)].map((client) =>
        client.disconnect()
      )
    );
  };

  return { first, pick, disconnect };
}

async function readOn<T extends Record<string, unknown>>(
  lane: Lane,
  query: Sql<T>
): Promise<T[]> {
  lane.inFlight += 1;
  try {
    const client = lane.client();
    return await (client instanceof Promise
      ? client.then((ready) => ready.query(query))
      : client.query(query));
  } finally {
    lane.inFlight -= 1;
  }
}

export function withReadLanes(args: ReadLanesArgs): PostgresSqlClient {
  const { primary } = args;
  const lanes = createLanes(args);
  let pendingWrites = 0;

  const ordered = async <T>(work: () => Promise<T>): Promise<T> => {
    pendingWrites += 1;
    try {
      return await work();
    } finally {
      pendingWrites -= 1;
    }
  };

  return {
    dbScope: primary.dbScope,
    connect: () => primary.connect(),
    disconnect: lanes.disconnect,
    query: <T extends Record<string, unknown>>(query: Sql<T>) => {
      if (!isPlainRead(query.sql)) return ordered(() => primary.query(query));
      return readOn(pendingWrites > 0 ? lanes.first : lanes.pick(), query);
    },
    run: (query) => ordered(() => primary.run(query)),
    transaction: (fn, mode) => ordered(() => primary.transaction(fn, mode)),
    prepare: <T extends Record<string, unknown>>(query: Sql<T>) => {
      const statement = primary.prepare(query);
      return {
        query: (params) => ordered(() => statement.query(params)),
        run: (params) => ordered(() => statement.run(params)),
      };
    },
  };
}
