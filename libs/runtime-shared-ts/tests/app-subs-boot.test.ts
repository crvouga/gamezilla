import { describe, expect, test } from 'bun:test';
import { APP as FULL_APP } from '@libs/runtime-shared-ts/app-subs';
import {
  APP as BOOT_APP,
  SURFACED_MUTATION_NAMES,
} from '@libs/runtime-shared-ts/app-subs-boot';

describe('app-subs-boot parity with app-subs', () => {
  test('declares the exact same subs, tables, domains, queries, sessionQueries, and topicMap', () => {
    expect(BOOT_APP.subNames).toEqual(FULL_APP.subNames);
    expect(BOOT_APP.tableNames).toEqual(FULL_APP.tableNames);
    expect(BOOT_APP.domains).toEqual(FULL_APP.domains);
    expect(BOOT_APP.sessionQueries).toEqual(FULL_APP.sessionQueries);
    expect(Object.keys(BOOT_APP.queries).sort()).toEqual(
      Object.keys(FULL_APP.queries).sort()
    );
    expect(Object.keys(BOOT_APP.topicMap).sort()).toEqual(
      Object.keys(FULL_APP.topicMap).sort()
    );
  });

  test('loads the exact same mutation registry lazily and matches surfaced mutation names', async () => {
    const [bootMutations, fullMutations] = await Promise.all([
      BOOT_APP.mutations(),
      FULL_APP.mutations(),
    ]);
    expect(Object.keys(bootMutations).sort()).toEqual(
      Object.keys(fullMutations).sort()
    );
    const expectedSurfaced = Object.values(fullMutations)
      .filter((m) => m.pendingUx === 'pending' || m.pendingUx === 'local')
      .map((m) => m.name)
      .sort();
    expect([...SURFACED_MUTATION_NAMES].sort()).toEqual(expectedSurfaced);
  });
});
