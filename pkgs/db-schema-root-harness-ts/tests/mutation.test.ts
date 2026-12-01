import { describe, expect, test } from 'bun:test';
import {
  type Mutant,
  runMutant,
} from '@pkgs/db-schema-root-harness-ts/mutants';

const conformance = {
  file: 'conformance.test.ts',
  pattern: 'production planner',
};
const negative = { file: 'negative-space.test.ts', pattern: '.' };
const simulation = {
  file: 'fault-sweep.test.ts',
  pattern: 'never leaves a half-applied',
};

const MUTANTS: readonly Mutant[] = [
  {
    id: 'allow-unique-on-existing-table',
    package: 'db-schema-root-shared-ts',
    file: 'plan-server.ts',
    search: '    ...uniqueIndexDrift(declared, catalog),\n',
    replace: '',
    killedBy: [conformance, negative],
  },
  {
    id: 'drop-valid-indexes',
    package: 'db-schema-root-shared-ts',
    file: 'plan-server.ts',
    search: 'if (branded === null || ix.invalid !== true) continue;',
    replace: 'if (branded === null) continue;',
    killedBy: [conformance, negative],
  },
  {
    id: 'tolerate-type-change',
    package: 'db-schema-root-shared-ts',
    file: 'compatibility.ts',
    search:
      'if (!logicalTypeMatch(expected.type, col.physical, mode, expected)) {',
    replace: 'if (Boolean(0)) {',
    killedBy: [conformance, negative],
  },
  {
    id: 'seal-unique-on-existing-table',
    package: 'db-schema-root-shared-ts',
    file: 'simulate-plan.ts',
    search: 'if (unique && !work.createdTables.has(op.table)) {',
    replace: 'if (Boolean(0)) {',
    killedBy: [negative],
  },
  {
    id: 'seal-widening-any-column',
    package: 'db-schema-root-shared-ts',
    file: 'simulate-plan.ts',
    search:
      "if (col.type !== 'integer' || !['int2', 'int4'].includes(physical)) {",
    replace: 'if (Boolean(0)) {',
    killedBy: [negative],
  },
  {
    id: 'sqlite-without-transaction',
    package: 'db-schema-sqlite-shared-ts',
    file: 'driver.ts',
    search: 'await client.transaction(async (tx) => {',
    replace:
      'await (async (fn: (tx: typeof client) => Promise<void>) => fn(client))(async (tx) => {',
    killedBy: [simulation],
  },
];

describe('removing a safety check makes verification fail', () => {
  for (const mutant of MUTANTS) {
    test(`mutant ${mutant.id} is killed`, () => {
      const run = runMutant(mutant);
      expect({ id: mutant.id, killed: run.killed }).toEqual({
        id: mutant.id,
        killed: true,
      });
    }, 180_000);
  }
});
