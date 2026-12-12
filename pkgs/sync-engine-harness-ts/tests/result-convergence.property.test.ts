import { expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  authorLeaderboard,
  notesTotal,
} from '@pkgs/sync-engine-harness-ts/result-queries';
import { openResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import fc from 'fast-check';

type Operation =
  | { readonly kind: 'write'; readonly owner: number }
  | { readonly kind: 'remove'; readonly index: number }
  | { readonly kind: 'notify' }
  | { readonly kind: 'deliver' }
  | { readonly kind: 'deliverTwice' }
  | { readonly kind: 'dropPushes' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'online' }
  | { readonly kind: 'tick'; readonly ms: number };

const operation: fc.Arbitrary<Operation> = fc.oneof(
  fc.record({ kind: fc.constant('write' as const), owner: fc.nat(2) }),
  fc.record({ kind: fc.constant('remove' as const), index: fc.nat(20) }),
  fc.constant({ kind: 'notify' as const }),
  fc.constant({ kind: 'deliver' as const }),
  fc.constant({ kind: 'deliverTwice' as const }),
  fc.constant({ kind: 'dropPushes' as const }),
  fc.constant({ kind: 'offline' as const }),
  fc.constant({ kind: 'online' as const }),
  fc.record({
    kind: fc.constant('tick' as const),
    ms: fc.integer({ min: 1, max: 40_000 }),
  })
);

function okValue(response: QueryResponse | undefined): unknown {
  if (response?.status !== 'ok' || !('result' in response))
    throw new Error('expected a result snapshot');
  return response.result.value;
}

type World = Awaited<ReturnType<typeof openResultWorld>>;
type Client = Awaited<ReturnType<World['openClient']>>;
type Ledger = { written: number; readonly live: string[] };

async function writeNote(
  w: World,
  ledger: Ledger,
  owner: number,
  at: string
): Promise<void> {
  const id = `n${String(ledger.written++)}`;
  ledger.live.push(id);
  await w.serverRun(
    sql`INSERT INTO notes (id, folder_id, title, body, owner_id, created_at, updated_at)
        VALUES (${id}, ${null}, ${id}, ${'b'}, ${`p${String(owner)}`}, ${at}, ${at})`
  );
}

async function removeNote(
  w: World,
  ledger: Ledger,
  index: number,
  at: string
): Promise<void> {
  if (ledger.live.length === 0) return;
  const id = ledger.live.splice(index % ledger.live.length, 1)[0] ?? '';
  await w.serverRun(
    sql`UPDATE notes SET deleted_at = ${at}, updated_at = ${at} WHERE id = ${id}`
  );
}

async function deliverLast(w: World): Promise<void> {
  if (w.push.log().length > 0)
    await w.push.deliverTwice(w.push.log().length - 1);
}

async function applyOperation(
  context: {
    readonly w: World;
    readonly alice: Client;
    readonly ledger: Ledger;
  },
  step: Operation
): Promise<void> {
  const { w, alice, ledger } = context;
  const at = new Date(w.time.clock.now()).toISOString();
  const handlers: { readonly [K in Operation['kind']]: () => Promise<void> } = {
    write: () =>
      writeNote(w, ledger, step.kind === 'write' ? step.owner : 0, at),
    remove: () =>
      removeNote(w, ledger, step.kind === 'remove' ? step.index : 0, at),
    notify: () => w.serverNotify(['user:notes-all'], ['notes']),
    deliver: () => w.push.deliver(),
    deliverTwice: () => deliverLast(w),
    dropPushes: async () => w.push.clearLog(),
    offline: async () => alice.link.offline(),
    online: async () => alice.link.online(),
    tick: async () => w.time.clock.advance(step.kind === 'tick' ? step.ms : 0),
  };
  await handlers[step.kind]();
  await alice.settle();
}

async function runOperations(operations: readonly Operation[]) {
  const w = await openResultWorld();
  try {
    const alice = await w.openClient({
      actorId: 'alice',
      reconcileIntervalMs: 10_000,
    });
    const total = alice.observe(notesTotal, {});
    const board = alice.observe(authorLeaderboard, { top: 3 });
    await alice.settle();
    const context = { w, alice, ledger: { written: 0, live: [] } };
    for (const step of operations) await applyOperation(context, step);
    alice.link.online();
    for (let heal = 0; heal < 4; heal += 1) {
      w.time.clock.advance(11_000);
      await alice.settle();
    }
    const [expectedTotal, expectedBoard] = await w.server.handlers.handleQuery(
      [
        { name: 'notesTotal', params: {} },
        { name: 'authorLeaderboard', params: { top: 3 } },
      ],
      'device-alice'
    );
    const observedTotal = total.state();
    const observedBoard = board.state();
    if (
      observedTotal.availability !== 'available' ||
      observedBoard.availability !== 'available'
    )
      throw new Error('results unavailable after healing');
    expect<unknown>(observedTotal.value).toEqual(okValue(expectedTotal));
    expect<unknown>(observedBoard.value).toEqual(okValue(expectedBoard));
  } finally {
    await w.dispose();
  }
}

test('stored results converge to the server computation after any mix of writes, lost, duplicated and late pushes, partitions and time', async () => {
  await assertProperty(
    'result convergence',
    fc.asyncProperty(fc.array(operation, { maxLength: 24 }), runOperations)
  );
}, 15_000);
