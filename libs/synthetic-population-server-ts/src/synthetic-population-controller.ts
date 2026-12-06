import type { SyntheticPopulationConfig } from '@libs/synthetic-population-shared-ts/config';
import { onSchedule } from '@libs/synthetic-population-shared-ts/daily-schedule';
import {
  type Persona,
  type PersonaContext,
  parsePersona,
  personaRandom,
  provisionPersona,
  readPersona,
} from '@libs/synthetic-population-shared-ts/persona';
import { syntheticAddress } from '@libs/synthetic-population-shared-ts/synthetic-address';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { admitted, sweepKeptAway } from './kept-away';
import { LeaseRepository } from './lease-repository';
import type {
  Lease,
  SyntheticPopulationPorts,
  WorkerHeartbeat,
} from './records';
import { isoAt, jsonValue } from './records';
import { SyntheticPopulationRepository } from './synthetic-population-repository';

type AssignmentRow = {
  id: string;
  username: string;
  email: string;
  checkpoint: unknown;
  account_id: string | null;
  paused: boolean;
  personality: unknown;
};
type ClaimedAssignment = {
  user: AssignmentRow;
  persona: Persona;
  lease: NonNullable<Awaited<ReturnType<LeaseRepository['acquire']>>>;
  config: SyntheticPopulationConfig;
};
export type Assignment = {
  lease: Lease;
  deviceId: string;
  username: string;
  email: string;
  registered: boolean;
  checkpoint: unknown;
  config: SyntheticPopulationConfig;
  persona: Persona;
};

export class SyntheticPopulationController {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: SyntheticPopulationPorts
  ) {}

  async heartbeat(value: WorkerHeartbeat, games: readonly string[] = []) {
    if (games.length > 0) await this.ensurePopulation(games);
    const now = isoAt(this.ports.clock.now());
    await this.db.run(
      sql`INSERT INTO population_workers (id, created_at, updated_at, application_version, capacity, draining, heartbeat_at, memory_bytes, cpu_milliseconds, lease_failures) VALUES (${value.workerId}, ${now}, ${now}, ${value.version}, ${value.capacity}, ${value.draining}, ${now}, ${value.memoryBytes}, ${value.cpuMilliseconds}, ${value.leaseFailures}) ON CONFLICT (id) DO UPDATE SET application_version = ${value.version}, capacity = ${value.capacity}, draining = ${value.draining}, heartbeat_at = ${now}, memory_bytes = ${value.memoryBytes}, cpu_milliseconds = ${value.cpuMilliseconds}, lease_failures = ${value.leaseFailures}, updated_at = ${now}`
    );
    await this.ports.notify();
    return new SyntheticPopulationRepository(this.db, this.ports).config();
  }

  private async ensurePopulation(games: readonly string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new SyntheticPopulationRepository(tx, this.ports);
      await repo.initialize();
      await tx.run(
        sql`UPDATE population_config SET revision = revision WHERE id = ${'default'}`
      );
      const { desired } = await repo.config();
      const size = (await populationPersonas(tx)).length;
      for (let added = size; added < desired; added += 1)
        await this.provision(tx, games);
    });
  }

  private async provision(
    tx: SqlTx,
    games: readonly string[]
  ): Promise<AssignmentRow> {
    const id = this.ports.createId();
    const email = syntheticAddress(id);
    const nowMs = this.ports.clock.now();
    const now = isoAt(nowMs);
    const persona = provisionPersona(id, personaRandom(id), {
      games,
      population: await populationPersonas(tx),
      nowMs,
    });
    await tx.run(
      sql`INSERT INTO population_users (id, created_at, updated_at, username, email, region, personality, paused, generation, activity) VALUES (${id}, ${now}, ${now}, ${persona.username}, ${email}, ${persona.homeRegion}, ${JSON.stringify(persona)}, ${false}, 0, ${'offline'})`
    );
    return {
      id,
      username: persona.username,
      email,
      checkpoint: null,
      account_id: null,
      paused: false,
      personality: persona,
    };
  }

  private async persistBackfilledPersonas(
    tx: SqlTx,
    updates: readonly { readonly id: string; readonly persona: Persona }[],
    now: string
  ): Promise<void> {
    await runSqlChunks(updates, 100, async (chunk) => {
      const personalityCases = chunk.map(
        (item) => sql`WHEN ${item.id} THEN ${JSON.stringify(item.persona)}`
      );
      const regionCases = chunk.map(
        (item) => sql`WHEN ${item.id} THEN ${item.persona.homeRegion}`
      );
      await tx.run(sql`
        UPDATE population_users
        SET personality = CASE id ${join(personalityCases, ' ')} ELSE personality END,
            region = CASE id ${join(regionCases, ' ')} ELSE region END,
            updated_at = ${now}
        WHERE id IN (${join(chunk.map((item) => item.id))})
      `);
    });
  }

  private async scheduled(
    tx: SqlTx,
    games: readonly string[],
    unreachable: readonly string[]
  ): Promise<(AssignmentRow & { personality: Persona }) | null> {
    const nowMs = this.ports.clock.now();
    const now = isoAt(nowMs);
    const candidates = await tx.query(
      sql<AssignmentRow>`SELECT id, username, email, checkpoint, account_id, paused, personality FROM population_users WHERE paused = ${false} AND deleted_at IS NULL AND (worker_id IS NULL OR lease_until <= ${now}) ORDER BY (kept_away_since IS NULL), kept_away_since, created_at, id LIMIT 1000`
    );
    let cachedPopulation:
      | Awaited<ReturnType<typeof populationPersonas>>
      | undefined;
    const backfilled: { readonly id: string; readonly persona: Persona }[] = [];
    let selected: (AssignmentRow & { personality: Persona }) | null = null;
    for (const user of candidates) {
      if (unreachable.includes(user.id)) continue;
      const stored = parsePersona(jsonValue(user.personality));
      let persona = stored;
      if (persona === null) {
        cachedPopulation ??= await populationPersonas(tx);
        persona = readPersona(jsonValue(user.personality), user, {
          games,
          population: cachedPopulation,
          nowMs,
        });
        backfilled.push({ id: user.id, persona });
      }
      if (onSchedule(persona.dailySchedule, nowMs)) {
        selected = { ...user, personality: persona };
        break;
      }
    }
    await this.persistBackfilledPersonas(tx, backfilled, now);
    return selected;
  }

  async claim(
    workerId: string,
    games: readonly string[] = [],
    unreachable: readonly string[] = []
  ): Promise<Assignment | null> {
    let assigned: ClaimedAssignment | null;
    try {
      assigned = await this.db.transaction(async (tx) => {
        const claimed = await this.claimAssignment(tx, workerId, {
          games,
          unreachable,
        });
        await sweepKeptAway(tx, this.ports.clock.now());
        return claimed;
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === '40001'
      )
        return null;
      throw error;
    }
    if (assigned === null) return null;
    await this.ports.notify();
    return {
      lease: assigned.lease,
      deviceId: assigned.lease.deviceId,
      username: assigned.user.username,
      email: assigned.user.email,
      registered: assigned.user.account_id !== null,
      checkpoint: assigned.user.checkpoint,
      config: assigned.config,
      persona: assigned.persona,
    };
  }

  private async chooseUser(
    tx: SqlTx,
    games: readonly string[],
    unreachable: readonly string[],
    config: SyntheticPopulationConfig
  ): Promise<AssignmentRow | null> {
    const scheduled = await this.scheduled(tx, games, unreachable);
    if (scheduled !== null) return scheduled;
    const personas = await populationPersonas(tx);
    return personas.length < config.desired ? this.provision(tx, games) : null;
  }

  private async claimAssignment(
    tx: SqlTx,
    workerId: string,
    asked: { games: readonly string[]; unreachable: readonly string[] }
  ): Promise<ClaimedAssignment | null> {
    const { games, unreachable } = asked;
    const repo = new SyntheticPopulationRepository(tx, this.ports);
    await repo.initialize();
    await tx.run(
      sql`UPDATE population_config SET revision = revision WHERE id = ${'default'}`
    );
    const config = await repo.config();
    const worker = await admittingWorker(tx, workerId, config, this.ports);
    if (worker === null) return null;
    const user = await this.chooseUser(tx, games, unreachable, config);
    if (user === null) return null;
    const lease = await new LeaseRepository(tx, this.ports).acquire(
      user.id,
      workerId,
      config.leaseMs
    );
    if (lease === null) return null;
    await admitted(tx, user.id);
    await repo.event({
      userId: user.id,
      workerId,
      generation: lease.generation,
      version: worker.application_version,
      name: 'WorkerLeaseAcquired',
    });
    const persona = parsePersona(jsonValue(user.personality));
    if (persona === null) throw new Error('A leased user has no persona');
    return { user, lease, config, persona };
  }
}

type AdmittingWorker = { capacity: number; application_version: string };

async function admittingWorker(
  tx: SqlTx,
  workerId: string,
  config: SyntheticPopulationConfig,
  ports: SyntheticPopulationPorts
): Promise<AdmittingWorker | null> {
  const alive = isoAt(ports.clock.now() - config.leaseMs);
  const workers = await tx.query(
    sql<AdmittingWorker>`SELECT capacity, application_version FROM population_workers WHERE id = ${workerId} AND draining = ${false} AND heartbeat_at > ${alive} AND deleted_at IS NULL`
  );
  const worker = workers[0];
  if (
    worker === undefined ||
    (config.preferredVersion !== '' &&
      worker.application_version !== config.preferredVersion)
  )
    return null;
  const online = await onlineNow(tx, ports.clock.now());
  const fleetFull =
    online.filter((user) => !user.finishing).length >= config.desired;
  const workerFull =
    online.filter((user) => user.worker_id === workerId).length >=
    Math.min(worker.capacity, config.capacityPerWorker);
  return fleetFull || workerFull ? null : worker;
}

async function populationPersonas(
  tx: SqlTx
): Promise<PersonaContext['population'][number][]> {
  const rows = await tx.query(
    sql<{
      username: string;
      personality: unknown;
    }>`SELECT username, personality FROM population_users WHERE deleted_at IS NULL ORDER BY created_at, id LIMIT 10000`
  );
  return rows.map((row) => ({
    ...parsePersona(jsonValue(row.personality)),
    username: row.username,
  }));
}

export async function onlineNow(
  tx: SqlTx,
  nowMs: number
): Promise<{ id: string; worker_id: string; finishing: boolean }[]> {
  const rows = await tx.query(
    sql<{
      id: string;
      worker_id: string;
      personality: unknown;
    }>`SELECT id, worker_id, personality FROM population_users WHERE worker_id IS NOT NULL AND lease_until > ${isoAt(nowMs)} AND deleted_at IS NULL ORDER BY id LIMIT 10000`
  );
  return rows.map((row) => {
    const persona = parsePersona(jsonValue(row.personality));
    return {
      id: row.id,
      worker_id: row.worker_id,
      finishing: persona !== null && !onSchedule(persona.dailySchedule, nowMs),
    };
  });
}
