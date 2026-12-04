import { present } from '@pkgs/assert-root-shared-ts/present';
import type { JsonValue } from '@pkgs/harness-root-shared-ts/json';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { MatchmakingDevice } from '@pkgs/matchmaking-root-shared-ts/device';
import type { SearchRequest } from '@pkgs/matchmaking-root-shared-ts/identity';
import type {
  TickOptions,
  TickResult,
} from '@pkgs/matchmaking-root-shared-ts/matchmaking';
import type {
  DistanceFormula,
  JoinInput,
  JoinResult,
  LeaveResult,
  UpdateFormulasResult,
} from '@pkgs/matchmaking-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { Hono } from 'hono';
import type { HarnessReplica, MatchmakingHarnessRuntime } from './api';
import type { ReplicaBootConfig } from './boot-replica';
import { bootReplicaOnStore } from './boot-replica';
import { refreshDevices } from './devices';
import type { ReplicaOps } from './handles';
import { buildHarnessReplica, joinOnReplica, resolveReplica } from './handles';
import type { MmReplicaBoot } from './node-kinds';

export type MatchmakingLastResults = {
  tick: TickResult | null;
  tickAll: readonly TickResult[] | null;
  leave: LeaveResult | null;
  update: UpdateFormulasResult | null;
  http: { readonly status: number; readonly body: JsonValue } | null;
  wait: 'waiting' | 'alreadyWaiting' | 'unavailable' | null;
  begin: JoinResult | null;
  offline: boolean;
};

export type MatchmakingHarness = MatchmakingHarnessRuntime & {
  readonly session: Session;
  readonly db: SqlClient;
  readonly ports: {
    readonly rng: SeededRng;
    readonly clock: Session['ports']['clock'];
  };
  readonly refs: Map<string, string>;
  readonly owners: Map<string, string>;
  deviceReplicaId: string | undefined;
  readonly devices: Map<string, MatchmakingDevice>;
  readonly begins: Map<string, JoinInput[]>;
  readonly changes: Map<
    string,
    { request: SearchRequest; formulas: readonly DistanceFormula[] }[]
  >;
  readonly last: MatchmakingLastResults;
  readonly apps: Map<string, Hono>;
};

type ReplicaRegistry = {
  readonly replicas: Map<string, HarnessReplica>;
  readonly owners: Map<string, string>;
  readonly ops: ReplicaOps;
  readonly firstId: string;
};

function buildReplicaRegistry(
  session: Session,
  boots: readonly MmReplicaBoot[]
): ReplicaRegistry {
  const replicas = new Map<string, HarnessReplica>();
  const owners = new Map<string, string>();
  const firstId = present(boots[0], 'boots[0]').id;
  const ops: ReplicaOps = {
    owners,
    createId: session.ports.createId,
    getMm: (replicaId) => resolveReplica(replicas, replicaId).mm,
    defaultReplicaId: firstId,
  };
  for (const boot of boots) {
    replicas.set(boot.id, buildHarnessReplica(ops, boot.id, boot.mm));
  }
  return { replicas, owners, ops, firstId };
}

function emptyLastResults(): MatchmakingLastResults {
  return {
    tick: null,
    tickAll: null,
    leave: null,
    update: null,
    http: null,
    wait: null,
    begin: null,
    offline: false,
  };
}

function makeAddReplica(args: {
  readonly store: import('./store').HarnessStore;
  readonly session: Session;
  readonly rng: SeededRng;
  readonly config: ReplicaBootConfig;
  readonly registry: ReplicaRegistry;
}): (id: string) => Promise<HarnessReplica> {
  const { store, session, rng, config, registry } = args;
  return async (id) => {
    if (registry.replicas.has(id)) {
      throw new Error(`matchmaking surface: replica ${id} already exists`);
    }
    const mm = await bootReplicaOnStore({
      store,
      clock: session.ports.clock,
      rng,
      replicaId: id,
      config,
    });
    const handle = buildHarnessReplica(registry.ops, id, mm);
    registry.replicas.set(id, handle);
    return handle;
  };
}

async function tickOneReplica(
  s: MatchmakingHarness,
  replicaId: string,
  opts: TickOptions | undefined
): Promise<TickResult> {
  const result = await s.replica(replicaId).tick(opts);
  await refreshDevices(s);
  return result;
}

async function tickEveryReplica(
  s: MatchmakingHarness,
  opts: TickOptions | undefined
): Promise<readonly TickResult[]> {
  const result = await Promise.all(
    [...s.replicas.values()].map((r) => r.tick(opts))
  );
  await refreshDevices(s);
  return result;
}

export function buildMatchmakingHarness(args: {
  readonly session: Session;
  readonly store: import('./store').HarnessStore;
  readonly boots: readonly MmReplicaBoot[];
  readonly config: ReplicaBootConfig;
  readonly rng: SeededRng;
}): MatchmakingHarness {
  const { session, store, boots, config, rng } = args;
  if (boots.length === 0) {
    throw new Error('buildMatchmakingHarness: no replicas booted');
  }
  const registry = buildReplicaRegistry(session, boots);
  const { replicas, owners, firstId, ops } = registry;

  const surface: MatchmakingHarness = {
    session,
    db: store.openClient(),
    replicas,
    refs: new Map<string, string>(),
    owners,
    deviceReplicaId: undefined,
    devices: new Map(),
    begins: new Map(),
    changes: new Map(),
    apps: new Map<string, Hono>(),
    last: emptyLastResults(),
    ports: {
      rng,
      clock: session.ports.clock,
    },
    replica: (id) => resolveReplica(replicas, id),
    addReplica: makeAddReplica({ store, session, rng, config, registry }),
    get mm() {
      return resolveReplica(replicas, firstId).mm;
    },
    join: (input, replicaId) =>
      joinOnReplica({ replicas, ops, firstId }, input, replicaId),
    tick: (opts, replicaId) =>
      tickOneReplica(surface, replicaId ?? firstId, opts),
    tickAll: (opts) => tickEveryReplica(surface, opts),
  };
  return surface;
}

export async function assertReplicaAgreement(
  surface: MatchmakingHarness
): Promise<void> {
  const replicaIds = [...surface.replicas.keys()];
  if (replicaIds.length === 0) {
    throw new Error('matchmaking.no-replicas: kit has no replicas');
  }
  const searches = [...surface.owners.entries()];
  for (const [participantId, ownerId] of searches) {
    let first: unknown;
    for (const [index, id] of replicaIds.entries()) {
      const st = await surface.replica(id).mm.status(ownerId, participantId);
      if (index === 0) first = st;
      else if (JSON.stringify(st) !== JSON.stringify(first))
        throw new Error(
          `matchmaking.replica-diverge: ${id} disagrees about ${participantId}`
        );
    }
  }
  for (const ownerId of new Set(surface.owners.values())) {
    let first: unknown;
    for (const [index, id] of replicaIds.entries()) {
      const current = await surface.replica(id).mm.current(ownerId);
      if (index === 0) first = current;
      else if (JSON.stringify(current) !== JSON.stringify(first))
        throw new Error(
          `matchmaking.replica-diverge: ${id} disagrees about ${ownerId}'s current wait`
        );
    }
  }
}
