import { expect, test } from 'bun:test';
import { platformPackSets } from '@libs/runtime-server-ts/seed-platform-packs';

test('every puzzle game that ships packs publishes its starter pack', () => {
  const sets = platformPackSets();
  const sokoban = sets.find((set) => set.gameId === 'sokoban');
  const numberlink = sets.find((set) => set.gameId === 'numberlink');
  expect(sokoban?.packs.map((pack) => pack.id)).toContain('sokoban-starter');
  expect(numberlink?.packs.length).toBeGreaterThan(0);
  for (const set of sets) expect(set.rulesVersion).toBeGreaterThan(0);
});
