import { DEFAULT_SYNTHETIC_POPULATION_CONFIG } from '@libs/synthetic-population-shared-ts/config';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SyntheticPopulationPorts } from './records';
import { isoAt } from './records';
import { SyntheticPopulationReads } from './synthetic-population-reads';

export class SyntheticPopulationRepository extends SyntheticPopulationReads {
  constructor(
    private readonly tx: SqlTx,
    private readonly ports: SyntheticPopulationPorts
  ) {
    super(tx, ports);
  }

  async initialize(): Promise<void> {
    const now = isoAt(this.ports.clock.now());
    await this.tx.run(
      sql`INSERT INTO population_config (id, created_at, updated_at, value, revision) VALUES (${'default'}, ${now}, ${now}, ${JSON.stringify(DEFAULT_SYNTHETIC_POPULATION_CONFIG)}, 0) ON CONFLICT (id) DO NOTHING`
    );
  }

  async event(input: PopulationEventInput): Promise<void> {
    const now = isoAt(this.ports.clock.now());
    const id = this.ports.createId();
    const correlationId =
      input.correlationId ?? input.userId ?? this.ports.createId();
    await this.tx.run(
      sql`INSERT INTO population_events (id, created_at, updated_at, user_id, worker_id, generation, application_version, correlation_id, event, context) VALUES (${id}, ${now}, ${now}, ${input.userId ?? null}, ${input.workerId ?? null}, ${input.generation ?? 0}, ${input.version ?? null}, ${correlationId}, ${input.name}, ${JSON.stringify(input.context ?? {})})`
    );
    this.logEvent(input);
  }

  private logEvent(input: PopulationEventInput): void {
    createLogger({
      name: 'synthetic-population',
      now: this.ports.clock.now,
    }).info(input.name, {
      userId: input.userId ?? null,
      workerId: input.workerId ?? null,
      generation: input.generation ?? 0,
      version: input.version ?? null,
      correlationId: input.correlationId ?? input.userId ?? null,
      action: contextField(input.context, 'action'),
      outcome: contextField(input.context, 'outcome'),
    });
  }
}

type PopulationEventInput = {
  userId?: string;
  workerId?: string;
  generation?: number;
  version?: string;
  name: string;
  context?: Record<string, unknown>;
  correlationId?: string;
};

function contextField(
  context: Record<string, unknown> | undefined,
  key: string
): unknown {
  return context?.[key] ?? null;
}
