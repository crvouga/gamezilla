import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { httpRequest, tick } from '@pkgs/matchmaking-root-harness-ts/actions';
import {
  NameAttr,
  RatingAttr,
  ratingWithin,
} from '@pkgs/matchmaking-root-harness-ts/attrs';
import { lastHttp } from '@pkgs/matchmaking-root-harness-ts/observations';
import {
  expectHttp,
  isJoinResult,
  isStatusResult,
} from '@pkgs/matchmaking-root-harness-ts/result-guards';
import { matchmaking } from '@pkgs/matchmaking-root-harness-ts/system';
import { serializeFormula } from '@pkgs/matchmaking-root-shared-ts/formula-wire';

// regression: matchmaking-incomplete-wait-blocks-pairing
test('a wait missing its rating cannot block two compatible people', async () => {
  await using s = await matchmaking.run({
    seed: 'incomplete-wait',
    args: { replicas: 1 },
  });
  const people = [
    { person: 'carol', data: NameAttr('carol') },
    { person: 'alice', data: { ...NameAttr('alice'), ...RatingAttr(1000) } },
    { person: 'bob', data: { ...NameAttr('bob'), ...RatingAttr(1050) } },
  ];
  const ids = new Map<string, string>();
  for (const { person, data } of people) {
    await s.apply(httpRequest, {
      path: '/join',
      method: 'POST',
      headers: { 'x-test-user': person },
      body: {
        requestId: `${person}-1`,
        data,
        formulas: [serializeFormula(ratingWithin(200))],
      },
    });
    const joined = expectHttp(await s.read(lastHttp), isJoinResult).body;
    ids.set(person, present(joined.participantId, 'joined.participantId'));
    await s.advanceTime(1);
  }
  await s.apply(tick, {});
  const statusFor = async (person: string): Promise<string | undefined> => {
    await s.apply(httpRequest, {
      path: `/status/${present(ids.get(person), 'ids.get(person)')}`,
      headers: { 'x-test-user': person },
    });
    return expectHttp(await s.read(lastHttp), isStatusResult).body.status;
  };
  expect(await statusFor('alice')).toBe('matched');
  expect(await statusFor('bob')).toBe('matched');
  expect(await statusFor('carol')).toBe('waiting');
});
