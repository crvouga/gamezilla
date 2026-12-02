import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  PreparedStatement,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { HarnessClientDbBundle } from './client';
import type { TransactionWrap } from './nested-transaction-wrap';
import { wrapNestedTransactions } from './nested-transaction-wrap';

export type CrashMoment = 'beforeCommit' | 'afterCommit';

export type DurableCrashArm = {
  readonly at: number;
  readonly when: CrashMoment;
};

export type DurableBoundary = {
  readonly index: number;
  readonly kind: 'statement' | 'transaction';
  readonly writes: readonly string[];
};

export type DurableCrash = {
  readonly clientId: string;
  readonly boundary: DurableBoundary;
  readonly when: CrashMoment;
};

export class HarnessProcessDied extends Error {
  constructor(clientId: string) {
    super(`harness: client ${clientId} process died at a durable boundary`);
    this.name = 'HarnessProcessDied';
  }
}

export type DurableCrashPointController = {
  readonly track: (clientId: string) => void;
  readonly tracks: (clientId: string) => boolean;
  readonly arm: (clientId: string, arm: DurableCrashArm) => void;
  readonly boundaries: (clientId: string) => readonly DurableBoundary[];
  readonly crashes: () => readonly DurableCrash[];
  readonly onKill: (listener: (clientId: string) => void) => void;
  readonly wrap: (
    clientId: string,
    raw: SqlClient,
    storage: HarnessClientDbBundle
  ) => SqlClient;
  readonly storage: (clientId: string) => HarnessClientDbBundle | undefined;
};

const WRITE_RE =
  /^\s*(?:WITH\b[\s\S]*?\)\s*)?(INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX|TRIGGER|VIEW)(?:\s+IF\s+NOT\s+EXISTS)?|DROP\s+(?:TABLE|INDEX|TRIGGER|VIEW)(?:\s+IF\s+EXISTS)?|ALTER\s+TABLE|PRAGMA\s+user_version\s*=)\s*["`]?(\w*)/i;

export function classifyWrite(text: string): string | null {
  const match = WRITE_RE.exec(text);
  if (match === null) return null;
  const verb = present(
    (match[1] ?? '').trim().split(/\s+/)[0],
    "(match[1] ?? '').trim().split(/\\s+/)[0]"
  ).toLowerCase();
  if (verb === 'pragma') return 'pragma user_version';
  return `${verb} ${match[2] ?? ''}`.trim();
}

type ClientState = {
  arm: DurableCrashArm | null;
  readonly log: DurableBoundary[];
};

type Generation = {
  readonly clientId: string;
  dead: boolean;
};

type Ctx = {
  readonly state: (clientId: string) => ClientState;
  readonly kill: (
    gen: Generation,
    boundary: DurableBoundary,
    when: CrashMoment
  ) => void;
};

function alive(gen: Generation): void {
  if (gen.dead) throw new HarnessProcessDied(gen.clientId);
}

function noteWrite(writes: string[], text: string): boolean {
  const label = classifyWrite(text);
  if (label === null) return false;
  if (!writes.includes(label)) writes.push(label);
  return true;
}

function guardedCall<T>(
  gen: Generation,
  writes: string[],
  text: string,
  call: () => Promise<T>
): Promise<T> {
  alive(gen);
  noteWrite(writes, text);
  return call();
}

function txLevel(
  gen: Generation,
  writes: string[],
  tx: SqlClient,
  inner: TransactionWrap
): SqlClient {
  return {
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    query: (q) => guardedCall(gen, writes, q.sql, () => tx.query(q)),
    run: (q) => guardedCall(gen, writes, q.sql, () => tx.run(q)),
    prepare: <T extends Record<string, unknown>>(
      q: Sql<T>
    ): PreparedStatement<T> => {
      const prepared = tx.prepare(q);
      return {
        query: (params) =>
          guardedCall(gen, writes, q.sql, () => prepared.query(params)),
        run: (params) =>
          guardedCall(gen, writes, q.sql, () => prepared.run(params)),
      };
    },
    transaction: (fn) => tx.transaction((nested) => fn(inner(nested))),
  };
}

function wrapTx(gen: Generation, tx: SqlClient, writes: string[]): SqlClient {
  return wrapNestedTransactions((level, inner) =>
    txLevel(gen, writes, level, inner)
  )(tx);
}

async function durableTransaction<T>(
  on: Engine,
  kind: DurableBoundary['kind'],
  fn: (tx: SqlClient) => Promise<T>
): Promise<T> {
  const { ctx, gen, inner } = on;
  alive(gen);
  let killAfter: DurableBoundary | null = null;
  const result = await inner.transaction(async (tx) => {
    alive(gen);
    const writes: string[] = [];
    const value = await fn(wrapTx(gen, tx, writes));
    if (writes.length === 0) return value;
    const s = ctx.state(gen.clientId);
    const entry: DurableBoundary = {
      index: s.log.length + 1,
      kind,
      writes,
    };
    s.log.push(entry);
    const arm = s.arm?.at === entry.index ? s.arm : null;
    if (arm?.when === 'beforeCommit') {
      ctx.kill(gen, entry, 'beforeCommit');
      throw new HarnessProcessDied(gen.clientId);
    }
    if (arm?.when === 'afterCommit') {
      gen.dead = true;
      killAfter = entry;
    }
    return value;
  });
  if (killAfter !== null) {
    ctx.kill(gen, killAfter, 'afterCommit');
    throw new HarnessProcessDied(gen.clientId);
  }
  return result;
}

type Engine = {
  readonly ctx: Ctx;
  readonly gen: Generation;
  readonly inner: SqlClient;
};

function wrapClient(ctx: Ctx, gen: Generation, inner: SqlClient): SqlClient {
  const on: Engine = { ctx, gen, inner };
  const single = <T>(
    text: string,
    direct: () => Promise<T>,
    inTx: (tx: SqlClient) => Promise<T>
  ): Promise<T> => {
    alive(gen);
    if (classifyWrite(text) === null) return direct();
    return durableTransaction(on, 'statement', inTx);
  };
  return {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query: (q) =>
      single(
        q.sql,
        () => inner.query(q),
        (tx) => tx.query(q)
      ),
    run: (q) =>
      single(
        q.sql,
        () => inner.run(q),
        (tx) => tx.run(q)
      ),
    prepare: <T extends Record<string, unknown>>(
      q: Sql<T>
    ): PreparedStatement<T> => {
      const prepared = inner.prepare(q);
      return {
        query: (params) =>
          single(
            q.sql,
            () => prepared.query(params),
            (tx) => tx.prepare(q).query(params)
          ),
        run: (params) =>
          single(
            q.sql,
            () => prepared.run(params),
            (tx) => tx.prepare(q).run(params)
          ),
      };
    },
    transaction: (fn) => durableTransaction(on, 'transaction', fn),
  };
}

export function createDurableCrashPointController(): DurableCrashPointController {
  const states = new Map<string, ClientState>();
  const tracked = new Set<string>();
  const storages = new Map<string, HarnessClientDbBundle>();
  const crashes: DurableCrash[] = [];
  const listeners: ((clientId: string) => void)[] = [];
  const state = (clientId: string): ClientState => {
    let found = states.get(clientId);
    if (found === undefined) {
      found = { arm: null, log: [] };
      states.set(clientId, found);
    }
    return found;
  };
  const ctx: Ctx = {
    state,
    kill: (gen, boundary, when) => {
      gen.dead = true;
      state(gen.clientId).arm = null;
      crashes.push({ clientId: gen.clientId, boundary, when });
      for (const listener of listeners) listener(gen.clientId);
    },
  };
  return {
    track: (clientId) => {
      tracked.add(clientId);
      state(clientId);
    },
    tracks: (clientId) => tracked.has(clientId),
    arm: (clientId, arm) => {
      tracked.add(clientId);
      state(clientId).arm = arm;
    },
    boundaries: (clientId) => [...(states.get(clientId)?.log ?? [])],
    crashes: () => [...crashes],
    onKill: (listener) => {
      listeners.push(listener);
    },
    wrap: (clientId, raw, storage) => {
      storages.set(clientId, storage);
      return wrapClient(ctx, { clientId, dead: false }, raw);
    },
    storage: (clientId) => storages.get(clientId),
  };
}
