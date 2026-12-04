import { describe, expect, test } from 'bun:test';
import { notificationIndependenceViolations } from './notification-independence';

const CONSUMER = 'libs/shop-server-ts/src/shop-consumers.ts';

function lint(files: Record<string, readonly string[]>): readonly string[] {
  return notificationIndependenceViolations(
    Object.entries(files).map(([path, lines]) => ({
      path,
      text: lines.join('\n'),
    }))
  );
}

function lines(violations: readonly string[]): readonly string[] {
  return violations.map((v) => v.split(': ')[0] ?? v);
}

describe('an outbox consumer never reads the request store', () => {
  test('a handler reading the request store is refused', () => {
    const violations = lint({
      [CONSUMER]: [
        'registry.register({',
        '  id: "shop-erase", on: orderErased,',
        '  handler: async (ctx, payload) => {',
        '    const db = requireRequestStore().sqlClient;',
        '    await eraseOrder(db, payload.orderId);',
        '  },',
        '});',
      ],
    });
    expect(lines(violations)).toEqual([`${CONSUMER}:4`]);
    expect(violations[0]).toContain('reads requireRequestStore');
  });

  test('a helper in the same file reading the request store is refused', () => {
    const violations = lint({
      [CONSUMER]: [
        'function openDb() {',
        '  return apiRequestAsyncLocalStorage.getStore()?.sqlClient;',
        '}',
        'export const consumer = defineOutboxConsumer({',
        '  id: "shop-erase", on: orderErased,',
        '  async handler(ctx, payload) { await eraseOrder(openDb(), payload); },',
        '});',
      ],
    });
    expect(lines(violations)).toEqual([`${CONSUMER}:2`]);
  });
});

describe('an outbox consumer never reads the request store', () => {
  test('a request-scoped accessor reached through another file of the package is refused', () => {
    const violations = lint({
      'libs/shop-server-ts/src/erase-order.ts': [
        'export async function eraseOrder(deps, id) {',
        '  await deps.getSqlClient().run(id);',
        '}',
      ],
      [CONSUMER]: [
        "import { eraseOrder } from './erase-order';",
        'registry.register({',
        '  id: "shop-erase", on: orderErased,',
        '  handler: async (ctx, payload) => eraseOrder(deps, payload.orderId),',
        '});',
      ],
    });
    expect(lines(violations)).toEqual([`${CONSUMER}:4`]);
    expect(violations[0]).toContain(
      'reaches getSqlClient through libs/shop-server-ts/src/erase-order.ts'
    );
  });

  test('a handler working in the delivery transaction is clean', () => {
    expect(
      lint({
        [CONSUMER]: [
          'registry.register({',
          '  id: "shop-erase", on: orderErased,',
          '  handler: async (ctx, payload) => {',
          '    await eraseOrder(ctx.tx, payload.orderId);',
          '  },',
          '});',
        ],
      })
    ).toEqual([]);
  });

  test('a request handler outside any consumer may read the request store', () => {
    expect(
      lint({
        [CONSUMER]: [
          'export function routes() {',
          '  return { handler: () => requireRequestStore().sqlClient };',
          '}',
        ],
      })
    ).toEqual([]);
  });
});

describe('a self-rescheduling consumer schedules its successor on every completing path', () => {
  test('an early return that ends the chain is refused', () => {
    const violations = lint({
      [CONSUMER]: [
        'registry.register({',
        '  id: "shop-recheck", on: recheckDue,',
        '  handler: async (ctx, payload) => {',
        '    const shop = shops.get(payload.shop);',
        '    if (shop === undefined) return;',
        '    await recheck(ctx, shop);',
        '    await scheduleRecheck(ctx.tx, payload);',
        '  },',
        '});',
      ],
    });
    expect(lines(violations)).toEqual([`${CONSUMER}:5`]);
    expect(violations[0]).toContain('completes without scheduling it');
  });
});

describe('a self-rescheduling consumer schedules its successor on every completing path', () => {
  test('a successor scheduled only under a condition does not cover the path', () => {
    expect(
      lines(
        lint({
          [CONSUMER]: [
            'registry.register({',
            '  id: "shop-recheck", on: recheckDue,',
            '  async handler(ctx, payload) {',
            '    const live = await recheck(ctx, payload);',
            '    live && (await scheduleRecheck(ctx.tx, payload));',
            '  },',
            '});',
          ],
        })
      )
    ).toEqual([`${CONSUMER}:5`]);
  });

  test('every path scheduling, directly or through a helper, or throwing is clean', () => {
    expect(
      lint({
        [CONSUMER]: [
          'async function checkAgainLater(ctx, payload) {',
          '  await scheduleRecheckAt(ctx.tx, payload, ctx.clock.now() + DAY_MS);',
          '}',
          'registry.register({',
          '  id: "shop-recheck", on: recheckDue,',
          '  handler: async (ctx, payload) => {',
          '    const shop = shops.get(payload.shop);',
          '    if (shop === undefined) throw new Error("shop missing");',
          '    const reading = await shop.read(payload.id);',
          '    if (reading === null) {',
          '      await checkAgainLater(ctx, payload);',
          '      return;',
          '    }',
          '    await scheduleRecheck(ctx.tx, payload);',
          '    return { notifyUserIds: [reading.owner] };',
          '  },',
          '});',
        ],
      })
    ).toEqual([]);
  });
});

describe('a self-rescheduling consumer schedules its successor on every completing path', () => {
  test('a consumer that never schedules its own successor is not a chain', () => {
    expect(
      lint({
        [CONSUMER]: [
          'registry.register(defineRecurringOutboxConsumer({',
          '  id: "shop-sweep", on: sweepDue, everyMs: 60_000,',
          '  handler: async (ctx) => {',
          '    if (await idle(ctx)) return;',
          '    await sweep(ctx);',
          '  },',
          '}));',
        ],
      })
    ).toEqual([]);
  });
});
