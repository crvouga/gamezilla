import { describe, expect, test } from 'bun:test';
import {
  type Mutant,
  runMutant,
} from '@pkgs/matchmaking-formal-harness-ts/mutants';

const simulation = { file: 'dst.test.ts', pattern: 'sqlite' };
const faults = { file: 'fault-sweep.test.ts', pattern: 'sqlite' };
const prune = { file: 'prune-regression.test.ts', pattern: 'sqlite' };
const lean = { file: 'formal-lean-conformance.test.ts', pattern: 'planGroups' };

const MUTANTS: readonly Mutant[] = [
  {
    id: 'prune-outside-transaction',
    package: 'matchmaking-sql-shared-ts',
    file: 'matchmaker.ts',
    search:
      'matchmakingTransaction(this.sqlClient, (tx) =>\n      tx.run(prunePartitionsQuery(new Date(this.now()).toISOString()))\n    );',
    replace:
      'this.sqlClient.run(\n      prunePartitionsQuery(new Date(this.now()).toISOString())\n    );',
    killedBy: [prune],
  },
  {
    id: 'formation-without-transaction',
    package: 'matchmaking-sql-shared-ts',
    file: 'match-pass.ts',
    search:
      'return matchmakingTransaction(args.sqlClient, (tx) => formMatches(tx, args));',
    replace: 'return formMatches(args.sqlClient, args);',
    killedBy: [faults],
  },
  {
    id: 'match-ended-searches',
    package: 'matchmaking-sql-shared-ts',
    file: 'match-pass.ts',
    search: 'AND w.deleted_at IS NULL AND o.available',
    replace: 'AND o.available',
    killedBy: [simulation],
  },
  {
    id: 'keep-matched-searches-waiting',
    package: 'matchmaking-sql-shared-ts',
    file: 'match-pass.ts',
    search: 'ids: group.map((p) => p.id),',
    replace: 'ids: [],',
    killedBy: [simulation, faults],
  },
  {
    id: 'ignore-restrictions',
    package: 'matchmaking-sql-shared-ts',
    file: 'match-pass.ts',
    search: '!restricted.has(JSON.stringify([a.ownerId, b.ownerId].sort())) &&',
    replace: '',
    killedBy: [simulation],
  },
  {
    id: 'stop-reports-matched-search-removed',
    package: 'matchmaking-sql-shared-ts',
    file: 'search-commands.ts',
    search:
      'ended_at = ${nowMs}\n      WHERE id = ${input.participantId} AND owner_id = ${input.ownerId} AND deleted_at IS NULL',
    replace:
      'ended_at = ${nowMs}\n      WHERE id = ${input.participantId} AND owner_id = ${input.ownerId}',
    killedBy: [simulation],
  },
  {
    id: 'group-skips-pairwise-check',
    package: 'matchmaking-root-shared-ts',
    file: 'groups.ts',
    search: '.filter((candidate) => search.acceptsPair(next, candidate));',
    replace: '.filter(() => true);',
    killedBy: [lean],
  },
];

describe('removing a matchmaking guard makes verification fail', () => {
  for (const mutant of MUTANTS) {
    test(`mutant ${mutant.id} is killed`, () => {
      const run = runMutant(mutant);
      expect(
        { id: mutant.id, killed: run.killed },
        run.output.slice(-3000)
      ).toEqual({
        id: mutant.id,
        killed: true,
      });
    }, 400_000);
  }
});
