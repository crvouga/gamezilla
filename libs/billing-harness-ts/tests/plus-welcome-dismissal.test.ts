import { expect, test } from 'bun:test';
import {
  dismissPlusWelcomeOn,
  type PersonUi,
} from '@libs/billing-harness-ts/billing-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';

function personSeeing(welcomeShown: boolean) {
  const taps: string[] = [];
  let shown = welcomeShown;
  const node = (testId: string) => ({
    isVisible: () =>
      Promise.resolve(testId === Handles.billingPlusWelcome && shown),
    tap: () => {
      taps.push(testId);
      if (testId === Handles.billingPlusWelcomeContinue) shown = false;
      return Promise.resolve();
    },
    expect: {
      hidden: () =>
        shown
          ? Promise.reject(new Error('the welcome is still showing'))
          : Promise.resolve(),
    },
  });
  const ui = { get: node } as unknown as PersonUi;
  return { ui, taps };
}

// regression: billing-harness-plus-welcome-blocks-taps
test('a person presses Continue on the Welcome to Plus modal before anything behind it', async () => {
  const { ui, taps } = personSeeing(true);
  await dismissPlusWelcomeOn(ui);
  expect(taps).toEqual([Handles.billingPlusWelcomeContinue]);
});

test('a person who is not shown the welcome presses nothing', async () => {
  const { ui, taps } = personSeeing(false);
  await dismissPlusWelcomeOn(ui);
  expect(taps).toEqual([]);
});
