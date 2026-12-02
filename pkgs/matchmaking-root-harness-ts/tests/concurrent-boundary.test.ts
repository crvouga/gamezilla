import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { MatchmakingHarnessBackend } from '@pkgs/matchmaking-root-harness-ts/api';
import {
  exampleAppSchema,
  NameAttr,
  RatingAttr,
  ratingWithin,
} from '@pkgs/matchmaking-root-harness-ts/attrs';
import { openHarnessStore } from '@pkgs/matchmaking-root-harness-ts/store';
import type { MatchmakingImplSqlOptions } from '@pkgs/matchmaking-sql-server-ts/matchmaking';
import { MatchmakingImplSql } from '@pkgs/matchmaking-sql-server-ts/matchmaking';

const begin = (ownerId: string, requestId: string) => ({
  ownerId,
  requestId,
  data: { ...NameAttr(ownerId), ...RatingAttr(1000) },
  formulas: [ratingWithin(50)],
});

async function adapters(
  backend: MatchmakingHarnessBackend,
  ports: Pick<MatchmakingImplSqlOptions, 'onFormed' | 'restrictionsFor'> = {}
) {
  const store = await openHarnessStore(backend);
  let nextId = 0;
  const replicas = Array.from(
    { length: 3 },
    () =>
      new MatchmakingImplSql({
        sqlClient: store.openClient(),
        schema: exampleAppSchema(),
        tuning: {
          now: () => 1700000000000,
          createId: () => `match-${String(++nextId)}`,
        },
        ...ports,
      })
  );
  await Promise.all(replicas.map((r) => r.ready()));
  return {
    replicas,
    async [Symbol.asyncDispose]() {
      await store.close();
    },
  };
}

async function simultaneousBegins(
  backend: MatchmakingHarnessBackend
): Promise<void> {
  await using lobby = await adapters(backend);
  const requests = ['phone-1', 'computer-1', 'phone-1'];
  const answers = await Promise.all(
    lobby.replicas.map((r, at) =>
      r.join(begin('alice', present(requests[at], 'requests[at]')))
    )
  );
  expect(new Set(answers.map((r) => r.participantId)).size).toBe(1);
  for (const [at, requestId] of requests.entries())
    expect(
      await present(lobby.replicas[at], 'lobby.replicas[at]').join(
        begin('alice', requestId)
      )
    ).toEqual(present(answers[at], 'answers[at]'));
}

async function competingFormation(
  backend: MatchmakingHarnessBackend
): Promise<void> {
  const handed: string[][] = [];
  await using lobby = await adapters(backend, {
    onFormed: async (_tx, fact) => {
      handed.push(fact.participants.map((p) => p.ownerId));
    },
  });
  for (const person of ['alice', 'bob', 'carol', 'dave'])
    await present(lobby.replicas[0], 'lobby.replicas[0]').join(
      begin(person, `${person}-1`)
    );
  const results = await Promise.all(lobby.replicas.map((r) => r.tick()));
  expect(results.reduce((n, r) => n + r.matches, 0)).toBe(2);
  expect(handed).toHaveLength(2);
  expect(new Set(handed.flat()).size).toBe(4);
  for (const person of ['alice', 'bob', 'carol', 'dave']) {
    const views = await Promise.all(
      lobby.replicas.map((r) => r.current(person))
    );
    expect(views[0]?.result?.status).toBe('matched');
    expect(views[1]).toEqual(views[0]);
    expect(views[2]).toEqual(views[0]);
  }
}

async function failedHandoffRollsBack(
  backend: MatchmakingHarnessBackend
): Promise<void> {
  await using lobby = await adapters(backend, {
    onFormed: async () => {
      throw new Error('handoff refused');
    },
  });
  await present(lobby.replicas[0], 'lobby.replicas[0]').join(
    begin('alice', 'alice-1')
  );
  await present(lobby.replicas[1], 'lobby.replicas[1]').join(
    begin('bob', 'bob-1')
  );
  await expect(
    present(lobby.replicas[2], 'lobby.replicas[2]').tick()
  ).rejects.toThrow('handoff refused');
  for (const replica of lobby.replicas)
    for (const person of ['alice', 'bob'])
      expect((await replica.current(person))?.result?.status).toBe('waiting');
}

async function consumerRestrictionsApply(
  backend: MatchmakingHarnessBackend
): Promise<void> {
  await using lobby = await adapters(backend, {
    restrictionsFor: async () => [['alice', 'bob']],
  });
  await present(lobby.replicas[0], 'lobby.replicas[0]').join(
    begin('alice', 'alice-1')
  );
  await present(lobby.replicas[1], 'lobby.replicas[1]').join(
    begin('bob', 'bob-1')
  );
  expect(
    await present(lobby.replicas[2], 'lobby.replicas[2]').canPair(
      'alice',
      'bob'
    )
  ).toBe(false);
  expect(
    (await present(lobby.replicas[2], 'lobby.replicas[2]').tick()).matches
  ).toBe(0);
}

function defineBackendBoundary(backend: MatchmakingHarnessBackend): void {
  describe(backend, () => {
    test('simultaneous begins on three replicas retain one owner and original receipts', () =>
      simultaneousBegins(backend));
    test('competing formation passes share no search and deliver each complete group once', () =>
      competingFormation(backend));
    test('a failed consuming handoff rolls both searches back to waiting', () =>
      failedHandoffRollsBack(backend));
    test('authoritative consumer restrictions apply to observation and formation', () =>
      consumerRestrictionsApply(backend));
  });
}

for (const backend of ['sqlite', 'postgres-live'] as const)
  defineBackendBoundary(backend);

/** A promise plus the function that settles it, created without assertions. */
function gate(): {
  readonly promise: Promise<void>;
  readonly open: () => void;
} {
  let open: (value: void) => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open: () => open() };
}

test('a suspended handoff never publishes an uncommitted match', async () => {
  const entered = gate();
  const release = gate();
  await using lobby = await adapters('sqlite', {
    onFormed: async () => {
      entered.open();
      await release.promise;
      throw new Error('handoff refused');
    },
  });
  await present(lobby.replicas[0], 'lobby.replicas[0]').join(
    begin('alice', 'alice-1')
  );
  await present(lobby.replicas[1], 'lobby.replicas[1]').join(
    begin('bob', 'bob-1')
  );
  const formation = present(lobby.replicas[0], 'lobby.replicas[0]')
    .tick()
    .catch((cause: unknown) => cause);
  await entered.promise;
  let published: string | undefined;
  const reading = present(lobby.replicas[1], 'lobby.replicas[1]')
    .current('alice')
    .then((view) => {
      published = view?.result?.status;
    });
  try {
    for (let at = 0; at < 32; at++) await Promise.resolve();
    expect(published).not.toBe('matched');
  } finally {
    release.open();
  }
  expect(await formation).toBeInstanceOf(Error);
  await reading;
  expect(published).toBe('waiting');
});
