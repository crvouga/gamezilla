import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  domainsFromTables,
  registerTables,
} from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import type {
  Mutation,
  MutationAuthorize,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import type {
  QueryContract,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  TopicMap,
  TopicMapEntry,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import { defineTopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import {
  createTurnGames,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  createPuzzleContentCatalog,
  type PuzzleContentCatalog,
} from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import type { AccountPrivacyContribution } from './account-privacy';
import { flattenSubs } from './flatten';
import type { SubManifest } from './manifest';

export type ComposedSubs = {
  readonly turnGames: TurnGames;
  readonly puzzleContents: PuzzleContentCatalog;
  readonly subNames: readonly string[];
  readonly tables: readonly TableDef[];
  readonly tableNames: readonly string[];
  readonly domains: readonly string[];
  readonly ownerOfTable: ReadonlyMap<string, string>;
  readonly schema: Schema;
  readonly queries: QueryRegistry;
  readonly sessionQueries: readonly string[];
  readonly topicMap: TopicMap;
  readonly mutations: () => Promise<MutationRegistry>;
  readonly surfacedMutationNames?: readonly string[] | undefined;
  readonly accountPrivacy: readonly AccountPrivacyContribution[];
  readonly authorizeMutation: MutationAuthorize;
};

function collectTables(subs: readonly SubManifest[]): {
  tables: TableDef[];
  ownerOfTable: Map<string, string>;
} {
  const tables: TableDef[] = [];
  const ownerOfTable = new Map<string, string>();
  for (const sub of subs) {
    for (const table of sub.tables) {
      const owner = ownerOfTable.get(table.name);
      assert.ok(
        owner === undefined,
        `composeSubs: table '${table.name}' is declared by both '${owner ?? ''}' and '${sub.name}' — a table belongs to exactly one sub`
      );
      ownerOfTable.set(table.name, sub.name);
      tables.push(table);
    }
  }
  return { tables, ownerOfTable };
}

function collectSessionQueries(
  subs: readonly SubManifest[]
): readonly string[] {
  const out: string[] = [];
  for (const sub of subs) {
    for (const name of sub.sessionQueries ?? []) {
      assert.ok(
        sub.queries.some((q) => q.name === name),
        `composeSubs: sub '${sub.name}' holds session query '${name}', which it does not define`
      );
      out.push(name);
    }
  }
  return out;
}

function collectTopicMap(
  subs: readonly SubManifest[],
  ownerOfTable: ReadonlyMap<string, string>
): TopicMap {
  const merged: Record<string, TopicMapEntry> = {};
  for (const sub of subs) {
    for (const [table, entry] of Object.entries(sub.topicMap)) {
      if (entry === undefined) continue;
      assert.ok(
        ownerOfTable.get(table) === sub.name,
        `composeSubs: sub '${sub.name}' maps topics for table '${table}', which it does not declare`
      );
      merged[table] = entry;
    }
  }
  return defineTopicMap(merged);
}

function collectQueries(subs: readonly SubManifest[]): QueryRegistry {
  const all: QueryContract[] = [];
  for (const sub of subs) {
    all.push(...sub.queries);
  }
  return queryRegistry(all);
}

async function loadMutations(
  subs: readonly SubManifest[]
): Promise<MutationRegistry> {
  const loaded = await Promise.all(subs.map((sub) => sub.mutations()));
  const all: Mutation<unknown>[] = [];
  for (const group of loaded) {
    all.push(...group);
  }
  return mutationRegistry(all);
}

export function composeSubs(roots: readonly SubManifest[]): ComposedSubs {
  const subs = flattenSubs(roots, 'composeSubs');
  const { tables, ownerOfTable } = collectTables(subs);
  const schema = registerTables(tables);
  let pending: Promise<MutationRegistry> | null = null;
  const accountPrivacy = subs.flatMap((sub) =>
    sub.accountPrivacy === undefined ? [] : [sub.accountPrivacy]
  );
  const guards = subs.flatMap((sub) =>
    sub.accountPrivacyGuard === undefined
      ? []
      : [sub.accountPrivacyGuard(accountPrivacy)]
  );
  return {
    turnGames: createTurnGames(subs.flatMap((sub) => sub.turnGames ?? [])),
    puzzleContents: createPuzzleContentCatalog(
      subs.flatMap((sub) => sub.puzzleContents ?? [])
    ),
    subNames: subs.map((sub) => sub.name),
    accountPrivacy,
    authorizeMutation: async (ctx) => {
      for (const guard of guards) await guard(ctx);
    },
    tables,
    tableNames: Object.keys(schema.snapshot().tables).sort(),
    domains: domainsFromTables(tables),
    ownerOfTable,
    schema,
    queries: collectQueries(subs),
    sessionQueries: collectSessionQueries(subs),
    topicMap: collectTopicMap(subs, ownerOfTable),
    mutations: () => {
      pending ??= loadMutations(subs);
      return pending;
    },
  };
}
