import { describe, expect, test } from 'bun:test';
import { onlineAfterRefresh } from '@libs/spaces-shared-ts/answer-connection';

const BUDGET_MS = 3_000;

function runImmediately(_ms: number, run: () => void): () => void {
  run();
  return () => undefined;
}

async function answersFromStatusWhenSweepNeverFinishes(): Promise<void> {
  const online = await onlineAfterRefresh({
    originAnswered: () => Promise.resolve(),
    refresh: () => new Promise<void>(() => undefined),
    online: () => true,
    budgetMs: BUDGET_MS,
    schedule: runImmediately,
  });
  expect(online).toBe(true);
}

async function usesSweepWhenItFinishesInsideBudget(): Promise<void> {
  let cancelled = false;
  const online = await onlineAfterRefresh({
    originAnswered: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    online: () => false,
    budgetMs: BUDGET_MS,
    schedule: () => () => {
      cancelled = true;
    },
  });
  expect(online).toBe(false);
  expect(cancelled).toBe(true);
}

async function sweepsOnlyAfterServerAnswered(): Promise<void> {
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
    budgetMs: BUDGET_MS,
    schedule: () => () => undefined,
  });
  await Promise.resolve();
  expect(order).toEqual([]);
  answer();
  expect(await pending).toBe(true);
  expect(order).toEqual(['answered', 'swept']);
}

async function stopsWaitingOnceBudgetRunsOut(): Promise<void> {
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
    budgetMs: BUDGET_MS,
    schedule: runImmediately,
  });
  expect(online).toBe(false);
  expect(gaveUp).toBe(true);
}

describe('onlineAfterRefresh', () => {
  test(
    'answers from the status it has when the sweep never finishes',
    answersFromStatusWhenSweepNeverFinishes
  );
  test(
    'uses the sweep when it finishes inside the budget',
    usesSweepWhenItFinishesInsideBudget
  );
  test(
    'sweeps only after the server has answered, within the same budget',
    sweepsOnlyAfterServerAnswered
  );
  test(
    'stops waiting for the server once the budget runs out',
    stopsWaitingOnceBudgetRunsOut
  );
});
