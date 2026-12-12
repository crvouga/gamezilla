import { expect, test } from 'bun:test';
import {
  assertDomSizeBudget,
  DOM_ELEMENT_BUDGET,
  DOM_SIZE_SAMPLE_MS,
  type DomSizePage,
  type DomSizeTimers,
  installDomSizeAssertion,
} from '@libs/app-root-client-ts/dom-size-assertion';

function fakeSampler(state: { elements: number; visible: boolean }): {
  readonly timers: DomSizeTimers;
  readonly page: DomSizePage;
  readonly tick: () => void;
  readonly running: () => boolean;
  readonly periods: number[];
} {
  let run: (() => void) | null = null;
  const periods: number[] = [];
  return {
    timers: {
      setInterval: (next, ms) => {
        run = next;
        periods.push(ms);
        return 1;
      },
      clearInterval: () => {
        run = null;
      },
    },
    page: {
      countElements: () => state.elements,
      isVisible: () => state.visible,
    },
    tick: () => run?.(),
    running: () => run !== null,
    periods,
  };
}

test('a document within the element budget passes', () => {
  expect(() => assertDomSizeBudget(1_300)).not.toThrow();
  expect(() => assertDomSizeBudget(DOM_ELEMENT_BUDGET)).not.toThrow();
});

test('a document past the element budget fails loudly', () => {
  expect(() => assertDomSizeBudget(DOM_ELEMENT_BUDGET + 1)).toThrow(
    'Document DOM size exceeded budget'
  );
});

test('the sampled guard trips once when the DOM grows past the budget, then stops', () => {
  const state = { elements: 900, visible: true };
  const fake = fakeSampler(state);
  const dispose = installDomSizeAssertion(fake.timers, fake.page);
  expect(fake.periods).toEqual([DOM_SIZE_SAMPLE_MS]);

  expect(() => fake.tick()).not.toThrow();
  state.elements = 18_151;
  expect(() => fake.tick()).toThrow('Document DOM size exceeded budget');
  expect(fake.running()).toBe(false);
  dispose();
});

test('the sampled guard skips hidden pages and stops when disposed', () => {
  const state = { elements: DOM_ELEMENT_BUDGET * 2, visible: false };
  const fake = fakeSampler(state);
  const dispose = installDomSizeAssertion(fake.timers, fake.page);
  expect(() => fake.tick()).not.toThrow();
  dispose();
  expect(fake.running()).toBe(false);
});

test('without a document there is nothing to sample', () => {
  const fake = fakeSampler({ elements: 0, visible: true });
  expect(() => installDomSizeAssertion(fake.timers, null)()).not.toThrow();
  expect(fake.running()).toBe(false);
});
