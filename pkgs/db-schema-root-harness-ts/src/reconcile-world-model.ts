import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { createFaultController, Fault } from './fault-client';
import type { ChainVersion, Mutation } from './schema-chain';

export const SIMULATED_ENGINES = ['postgres', 'sqlite'] as const;

export type EngineName = (typeof SIMULATED_ENGINES)[number];

export type WorldArgs = {
  readonly engine: EngineName;
  readonly mutations: readonly Mutation[];
};

export type ColumnFacts = ReadonlyMap<string, string>;

export type CatalogFacts = {
  readonly tables: ReadonlyMap<string, ColumnFacts>;
  readonly indexes: ReadonlySet<string>;
};

type RowFacts = Readonly<Record<string, string | number>>;

export type Outcome = {
  readonly version: number;
  readonly fault: Fault;
  readonly failed: boolean;
  readonly committed: boolean;
  readonly before: CatalogFacts;
  readonly after: CatalogFacts;
  readonly statements: readonly string[];
  readonly newest: number;
};

export type World = {
  readonly engine: EngineName;
  readonly chain: readonly ChainVersion[];
  readonly controller: ReturnType<typeof createFaultController>;
  readonly client: SqlClient;
  readonly introspect: () => Promise<CatalogFacts>;
  readonly reconciled: Set<number>;
  readonly deployed: Set<number>;
  readonly acked: Map<string, RowFacts>;
  readonly dispose: () => Promise<void>;
  nextRow: number;
  previous: CatalogFacts;
  outcome: Outcome | null;
  secondRunStatements: readonly string[] | null;
  readFailure: string | null;
};

export function versionAt(world: World, version: number): ChainVersion {
  return present(world.chain[version], `chain version ${String(version)}`);
}
