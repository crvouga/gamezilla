import { expect, test } from 'bun:test';
import {
  arrayOf,
  checked,
  integerBetween,
  isAny,
  isString,
  literal,
  objectOf,
  optional,
  parseChecked,
  recordOf,
} from './checked-shape';

const entry = objectOf({
  name: isString,
  count: integerBetween(0, 9),
  note: optional(isString),
});

test('an object matches when every required field matches and optional fields may be absent', () => {
  expect(entry({ name: 'a', count: 3 })).toBe(true);
  expect(entry({ name: 'a', count: 3, note: 'x' })).toBe(true);
  expect(entry({ name: 'a', count: 3, note: 4 })).toBe(false);
});

test('a missing, out-of-range or non-object value fails', () => {
  expect(entry({ name: 'a' })).toBe(false);
  expect(entry({ name: 'a', count: 10 })).toBe(false);
  expect(entry({ name: 'a', count: 1.5 })).toBe(false);
  expect(entry(null)).toBe(false);
  expect(entry([])).toBe(false);
});

test('arrays and records check every entry', () => {
  expect(arrayOf(isString)(['a', 'b'])).toBe(true);
  expect(arrayOf(isString)(['a', 1])).toBe(false);
  expect(recordOf(isString)({ a: 'x' })).toBe(true);
  expect(recordOf(isString)({ a: 1 })).toBe(false);
});

test('a literal matches only its value, and parseChecked names the failing input', () => {
  const version = objectOf({ version: literal(1) });
  expect(literal(1)(1)).toBe(true);
  expect(literal(1)(2)).toBe(false);
  expect(parseChecked(version, '{"version":1}', 'the file')).toEqual({
    version: 1,
  });
  expect(() => parseChecked(version, '{"version":2}', 'the file')).toThrow(
    'the file does not have the expected shape'
  );
});

test('isAny rejects only a missing value, and checked narrows a matching one', () => {
  expect(isAny(null)).toBe(true);
  expect(isAny(undefined)).toBe(false);
  expect(checked(isString, 'x', 'value')).toBe('x');
});
