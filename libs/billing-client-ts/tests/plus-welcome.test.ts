import { expect, test } from 'bun:test';
import { plusWelcomeDue } from '@libs/billing-client-ts/plus-welcome-state';

test('a new trialing membership is welcomed once', () => {
  expect(plusWelcomeDue({ state: 'trialing', welcomed: false })).toBe(true);
  expect(plusWelcomeDue({ state: 'active', welcomed: false })).toBe(true);
  expect(plusWelcomeDue({ state: 'trialing', welcomed: true })).toBe(false);
});

test('a free account and a membership still loading are not welcomed', () => {
  expect(plusWelcomeDue({ state: 'none', welcomed: false })).toBe(false);
  expect(plusWelcomeDue({ state: 'loading', welcomed: false })).toBe(false);
  expect(plusWelcomeDue({ state: 'ended', welcomed: false })).toBe(false);
  expect(plusWelcomeDue({ state: 'confirming', welcomed: false })).toBe(false);
});
