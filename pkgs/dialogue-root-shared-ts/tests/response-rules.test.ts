import { expect, test } from 'bun:test';
import {
  createHistory,
  type ResponseRule,
  recordResponse,
  selectResponse,
  variation,
} from '../src/response-rules';

type Response = { text: string; speech?: string };
const basic: ResponseRule<Response> = {
  criteria: { concept: 'arrived' },
  response: { text: 'Welcome.' },
  group: 'arrival',
  priority: 0,
};
const returning: ResponseRule<Response> = {
  ...basic,
  criteria: { concept: 'arrived', returning: true },
  response: { text: 'Good to see you again.', speech: 'Welcome back.' },
  once: 'welcome',
};
const query = { concept: 'arrived', returning: true };

test('specificity breaks priority ties and a response can be text only', () => {
  const history = createHistory<Response>();
  const rules = [basic, returning];
  expect(selectResponse(query, rules, history, 0).rule?.response).toEqual(
    returning.response
  );
  expect(
    selectResponse(basic.criteria, rules, history, 0).rule?.response
  ).toEqual({ text: 'Welcome.' });
  expect(
    selectResponse(query, [returning, { ...basic, priority: 1 }], history, 0)
      .rule?.response
  ).toEqual(basic.response);
  expect(
    selectResponse({ concept: 'departed' }, rules, history, 0).reason
  ).toBe('no matching rule');
});

test('a once-only response falls back to another eligible rule in the same scope', () => {
  const history = createHistory<Response>();
  const used = recordResponse(history, returning, 1);
  expect(selectResponse(query, [returning], used, 2).reason).toBe(
    'already used'
  );
  expect(selectResponse(query, [returning, basic], used, 2).rule).toBe(basic);
  expect(selectResponse(query, [returning], history, 2).rule).toBe(returning);
});

test('cooldowns use the caller clock, suppressed queries leave history untouched', () => {
  const rule = {
    ...basic,
    interval: 2,
    cooldown: { group: 'location', duration: 4 },
    rateLimit: { count: 2, window: 10 },
  };
  const first = recordResponse(createHistory<Response>(), rule, 0);
  expect(selectResponse(query, [rule], first, 1).reason).toBe(
    'global cooldown'
  );
  expect(selectResponse(query, [rule], first, 2).reason).toBe('group cooldown');
  expect(selectResponse(query, [rule], first, 4).rule).toBe(rule);
  const second = recordResponse(first, rule, 4);
  expect(selectResponse(query, [rule], second, 8).reason).toBe('rate limit');
  expect(selectResponse(query, [rule], second, 10).rule).toBe(rule);
  expect(variation(['A', 'B'], first.counts['arrival'] ?? 0)).toBe('B');
  expect(variation(['A', 'B'], second.counts['arrival'] ?? 0)).toBe('A');
});
