// @io-wall-ok dynamic
import { DEVICE_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import type { Snapshot } from '@pkgs/alloy-shared-ts/world';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { ProductHarness } from './harness';
import { accountIdOf, actorLocalSql } from './identity';
import type { OpenHarness } from './open-harness';

export type Names = (id: string) => string;

export type World = Omit<Snapshot, 'label'>;

export type Store = 'server' | 'device';

export type Projection = (
  db: SqlTx,
  names: Names,
  store: Store
) => Promise<World>;

export type Capture = (moment: string) => Promise<void>;

export type Scenario = {
  readonly name: string;
  readonly run: (s: OpenHarness, capture: Capture) => Promise<void>;
};

export type StoredWorlds = {
  readonly server: readonly Snapshot[];
  readonly device: readonly Snapshot[];
};

type OpenPackageHarness = () => Promise<OpenHarness>;

async function deviceIdOf(
  h: ProductHarness,
  actorId: string
): Promise<string | null> {
  const env = await h.harness.client(actorId);
  const id = env.secureStorage.getValue(DEVICE_ID_KEY);
  return typeof id === 'string' && id.length > 0 ? id : null;
}

function unused(taken: ReadonlySet<string>, name: string): string {
  const candidates = Array.from({ length: taken.size + 1 }, (_, index) =>
    index === 0 ? name : `${name} (${String(index + 1)})`
  );
  return present(
    candidates.find((candidate) => !taken.has(candidate)),
    `an unused name for ${name}`
  );
}

async function nameActors(
  h: ProductHarness,
  names: Map<string, string>
): Promise<void> {
  const taken = new Set(names.values());
  const give = (id: string | null, name: string) => {
    if (id === null || names.has(id)) return;
    const unique = unused(taken, name);
    names.set(id, unique);
    taken.add(unique);
  };
  const server = h.harness.serverSql.sqlClient;
  for (const actorId of [...h.actors.keys()].sort()) {
    give(await accountIdOf(h, actorId), actorId);
    give(await selfOf(server, h, actorId), actorId);
    give(await deviceIdOf(h, actorId), `device of ${actorId}`);
  }
}

async function selfOf(
  db: SqlTx,
  h: ProductHarness,
  actorId: string
): Promise<string | null> {
  const device = await deviceIdOf(h, actorId);
  if (device === null) return null;
  const rows = await db.query(sql<{ readonly user_id: string | null }>`
    SELECT user_id FROM auth_devices
    WHERE id = ${device} AND deleted_at IS NULL`);
  return rows[0]?.user_id ?? null;
}

async function readStores(
  h: ProductHarness,
  label: string,
  project: Projection,
  table: Map<string, string>
): Promise<StoredWorlds> {
  await nameActors(h, table);
  const names: Names = (id) => table.get(id) ?? id;
  const server: Snapshot = {
    label: `server database ${label}`,
    ...(await project(h.harness.serverSql.sqlClient, names, 'server')),
  };
  const device: Snapshot[] = [];
  for (const actorId of [...h.actors.keys()].sort()) {
    const db = actorLocalSql(h, actorId);
    if (db === null) continue;
    device.push({
      label: `device of ${actorId} ${label}`,
      ...(await project(db, names, 'device')),
    });
  }
  return { server: [server], device };
}

export async function captureWorlds(
  open: OpenPackageHarness,
  scenarios: readonly Scenario[],
  project: Projection
): Promise<StoredWorlds> {
  const server: Snapshot[] = [];
  const device: Snapshot[] = [];
  for (const scenario of scenarios) {
    await using s = await open();
    const table = new Map<string, string>();
    const read = async (label: string) => {
      const stored = await s.read((h) => readStores(h, label, project, table));
      server.push(...stored.server);
      device.push(...stored.device);
    };
    await scenario.run(s, (moment) => read(`in: ${scenario.name}, ${moment}`));
    await read(`after: ${scenario.name}`);
  }
  return { server, device };
}

type WorldsRegistry = Map<string, Promise<StoredWorlds>>;

const WORLDS_KEY = Symbol.for('harness.alloy.stored-worlds');

function worldsRegistry(): WorldsRegistry {
  const existing: unknown = Reflect.get(globalThis, WORLDS_KEY);
  if (existing instanceof Map) return existing;
  const created: WorldsRegistry = new Map();
  Reflect.set(globalThis, WORLDS_KEY, created);
  return created;
}

export function sharedWorlds(
  structure: string,
  build: () => Promise<StoredWorlds>
): () => Promise<StoredWorlds> {
  return () => {
    const registry = worldsRegistry();
    let pending = registry.get(structure);
    if (pending === undefined) {
      pending = build();
      registry.set(structure, pending);
    }
    return pending;
  };
}
