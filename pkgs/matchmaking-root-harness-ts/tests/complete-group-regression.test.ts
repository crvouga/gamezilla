import { expect, test } from 'bun:test';
import { join, tick } from '@pkgs/matchmaking-root-harness-ts/actions';
import {
  NameAttr,
  RatingAttr,
  ratingWithin,
} from '@pkgs/matchmaking-root-harness-ts/attrs';
import { statusOf } from '@pkgs/matchmaking-root-harness-ts/observations';
import { expectStatus } from '@pkgs/matchmaking-root-harness-ts/result-guards';
import { matchmaking } from '@pkgs/matchmaking-root-harness-ts/system';

test('an earlier incompatible choice cannot hide a complete group', async () => {
  await using s = await matchmaking.run({
    seed: 'complete-group',
    args: { replicas: 3 },
  });
  const people = [
    { person: 'bob', rating: 1050, range: 200 },
    { person: 'alice', rating: 1000, range: 50 },
    { person: 'carol', rating: 1100, range: 200 },
    { person: 'dave', rating: 1150, range: 200 },
  ];
  for (const person of people) {
    await s.apply(join, {
      ref: person.person,
      input: {
        data: { ...NameAttr(person.person), ...RatingAttr(person.rating) },
        formulas: [ratingWithin(person.range)],
        groupSize: 3,
      },
    });
    await s.advanceTime(1);
  }
  await s.apply(tick, { replicaId: 'r2' });
  const bob = expectStatus(await s.read(statusOf, 'bob'));
  const carol = expectStatus(await s.read(statusOf, 'carol'));
  const dave = expectStatus(await s.read(statusOf, 'dave'));
  expect(bob?.status).toBe('matched');
  expect(carol?.status).toBe('matched');
  expect(dave?.status).toBe('matched');
  if (
    bob?.status !== 'matched' ||
    carol?.status !== 'matched' ||
    dave?.status !== 'matched'
  )
    return;
  expect(new Set([bob.matchId, carol.matchId, dave.matchId]).size).toBe(1);
  expect(bob.peers).toHaveLength(2);
  expect(expectStatus(await s.read(statusOf, 'alice'))?.status).toBe('waiting');
});

test('a per-person range is not pruned by the host default radius', async () => {
  await using s = await matchmaking.run({
    seed: 'formula-radius',
    args: { replicas: 3, schema: { primaryNumericKey: RatingAttr.key } },
  });
  for (const person of [
    { name: 'alice', rating: 1000 },
    { name: 'bob', rating: 1199 },
  ]) {
    await s.apply(join, {
      ref: person.name,
      input: {
        data: { ...NameAttr(person.name), ...RatingAttr(person.rating) },
        formulas: [ratingWithin(200)],
      },
    });
  }
  await s.apply(tick, { replicaId: 'r1' });
  expect(expectStatus(await s.read(statusOf, 'alice'))?.status).toBe('matched');
  expect(expectStatus(await s.read(statusOf, 'bob'))?.status).toBe('matched');
});
