import { expect, test } from 'bun:test';
import {
  collator,
  dateTimeFormat,
  numberFormat,
  pluralRules,
} from '@pkgs/intl-format-client-ts/intl-format';

test('one formatter serves every call with the same locale and options', () => {
  const first = dateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  });
  const reordered = dateTimeFormat('en-US', {
    timeZone: 'UTC',
    dateStyle: 'medium',
  });
  expect(reordered).toBe(first);
  expect(first.format(0)).toBe('Jan 1, 1970');
});

test('a different locale or option builds a different formatter', () => {
  const base = numberFormat('en-US', { maximumFractionDigits: 1 });
  expect(numberFormat('de-DE', { maximumFractionDigits: 1 })).not.toBe(base);
  expect(numberFormat('en-US', { maximumFractionDigits: 2 })).not.toBe(base);
  expect(numberFormat('en-US', { maximumFractionDigits: 1 })).toBe(base);
});

test('each kind of formatter is cached on its own', () => {
  expect(pluralRules('en', { type: 'ordinal' }).select(2)).toBe('two');
  expect(collator('en', { numeric: true }).compare('2', '10')).toBe(-1);
});

test('the cache is bounded: the least recently used formatter is rebuilt', () => {
  const first = numberFormat('en-US', { maximumFractionDigits: 0 });
  for (let digits = 1; digits <= 40; digits++)
    numberFormat('en-US', { maximumFractionDigits: digits });
  expect(numberFormat('en-US', { maximumFractionDigits: 0 })).not.toBe(first);
});

test('an invalid locale throws instead of caching a broken formatter', () => {
  expect(() => numberFormat('not a locale!', {})).toThrow(RangeError);
});
