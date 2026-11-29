import { describe, expect, test } from 'bun:test';
import { onlineAfterRefresh } from '@libs/spaces-shared-ts/answer-connection';

describe('onlineAfterRefresh', () => {
  // regression: journey-host-stuck-on-own-join
  test('answers from the status it has when the sweep never finishes', async () => {
    const online = await onlineAfterRefresh({
      originAnswered: () => Promise.resolve(),
      refresh: () => new Promise<void>(() => undefined),
      online: () => true,
      budgetMs: 3_000,
      schedule: (_ms, run) => {
        run();
        return () => undefined;
      },
    });
    expect(online).toBe(true);
  });

  test('uses the sweep when it finishes inside the budget', async () => {
    let cancelled = false;
    const online = await onlineAfterRefresh({
      originAnswered: () => Promise.resolve(),
      refresh: () => Promise.resolve(),
      online: () => false,
      budgetMs: 3_000,
      schedule: () => () => {
        cancelled = true;
      },
    });
    expect(online).toBe(false);
    expect(cancelled).toBe(true);
  });

  test('sweeps only after the server has answered, within the same budget', async () => {
    const order: string[] = [];
    let answer = (): void => undefined;
    const pending = onlineAfterRefresh({
      originAnswered: () =>
        new Promise<void>((resolve) => {
          answer = () => {
            order.push('answered');
            resolve();
          };
        }),
      refresh: () => {
        order.push('swept');
        return Promise.resolve();
      },
      online: () => true,
      budgetMs: 3_000,
      schedule: () => () => undefined,
    });
    await Promise.resolve();
    expect(order).toEqual([]);
    answer();
    expect(await pending).toBe(true);
    expect(order).toEqual(['answered', 'swept']);
  });

  test('stops waiting for the server once the budget runs out', async () => {
    let gaveUp = false;
    const online = await onlineAfterRefresh({
      originAnswered: (giveUp) =>
        new Promise<void>((_resolve, reject) => {
          giveUp.addEventListener('abort', () => {
            gaveUp = true;
            reject(new Error('gave up'));
          });
        }),
      refresh: () => Promise.reject(new Error('never swept')),
      online: () => false,
      budgetMs: 3_000,
      schedule: (_ms, run) => {
        run();
        return () => undefined;
      },
    });
    expect(online).toBe(false);
    expect(gaveUp).toBe(true);
  });
});
