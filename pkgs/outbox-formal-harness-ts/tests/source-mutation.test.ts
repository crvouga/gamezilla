import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { runKiller, runMutant } from '@pkgs/outbox-formal-harness-ts/mutants';
import { TLA_DIR } from '@pkgs/outbox-formal-harness-ts/paths';
import { SOURCE_MUTANTS } from '@pkgs/outbox-formal-harness-ts/source-mutants';

describe('removing a guard the models rely on makes an outbox test fail', () => {
  test('every source mutant names the TLA+ configuration that removes the same guard', () => {
    const configs = new Set(readdirSync(TLA_DIR));
    for (const mutant of SOURCE_MUTANTS) {
      expect(configs.has(mutant.model), mutant.id).toBe(true);
    }
    const ids = SOURCE_MUTANTS.map((mutant) => mutant.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const mutant of SOURCE_MUTANTS) {
    test(`mutant ${mutant.id} is killed by ${mutant.killedBy.file}`, () => {
      const unmutated = runKiller(null, mutant.killedBy);
      expect(unmutated.status, unmutated.output.slice(-2000)).toBe(0);
      const run = runMutant(mutant);
      expect(
        { id: mutant.id, killed: run.killed },
        run.output.slice(-2000)
      ).toEqual({ id: mutant.id, killed: true });
    }, 180_000);
  }
});
