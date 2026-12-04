import { expect, test } from 'bun:test';
import { join, tick } from '@pkgs/matchmaking-root-harness-ts/actions';
import {
  ModeAttr,
  NameAttr,
  RatingAttr,
  RegionAttr,
  ratingWithin,
} from '@pkgs/matchmaking-root-harness-ts/attrs';
import { statusOf } from '@pkgs/matchmaking-root-harness-ts/observations';
import { expectStatus } from '@pkgs/matchmaking-root-harness-ts/result-guards';
import { matchmaking } from '@pkgs/matchmaking-root-harness-ts/system';

// regression: matchmaking-pool-signature-collision
test('pools whose values contain the old separator stay distinct', async () => {
  await using s = await matchmaking.run({
    seed: 'pool-signature-collision',
    args: {
      replicas: 1,
      schema: { partitionKeys: [RegionAttr.key, ModeAttr.key] },
    },
  });
  const people = [
    { person: 'alice', region: 'a\u001fb', mode: '' },
    { person: 'bob', region: 'a', mode: 'b\u001f' },
  ];
  for (const { person, region, mode } of people) {
    await s.apply(join, {
      ref: person,
      input: {
        data: {
          ...NameAttr(person),
          ...RatingAttr(1000),
          ...RegionAttr(region),
          ...ModeAttr(mode),
        },
        formulas: [ratingWithin(200)],
      },
    });
  }
  await s.apply(tick, {});
  expect(expectStatus(await s.read(statusOf, 'alice'))?.status).toBe('waiting');
  expect(expectStatus(await s.read(statusOf, 'bob'))?.status).toBe('waiting');
});
