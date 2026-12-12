import { expect, test } from 'bun:test';
import { userTextViolations } from './user-text-contract';

const CLIENT = 'libs/example-client-ts/src/rows.ts';

function errors(text: string, path = CLIENT) {
  return userTextViolations([{ path, text }], {}, {});
}

test('a row or result cannot carry a name as a plain string', () => {
  expect(errors('sql<{ username: string | null }>`SELECT 1`')).toHaveLength(1);
  expect(
    errors('type Row = { host_username: string };\nsql<Row>`SELECT 1`')
  ).toHaveLength(1);
  expect(errors('z.object({ relatedUsername: z.string() })')).toHaveLength(1);
  expect(
    errors("sql<{ username: UserWritten<'username'> }>`SELECT 1`")
  ).toEqual([]);
});

test('titles are user text when they come from spaces or puzzles', () => {
  expect(
    errors('sql<{ title: string }>`SELECT title FROM spaces`')
  ).toHaveLength(1);
  expect(
    errors('sql<{ title: string }>`SELECT title FROM notifications`')
  ).toEqual([]);
});

test('a screen cannot unwrap user text without saying why', () => {
  const unwrapping = 'const shown = storedText(row.username);';
  expect(errors(unwrapping)).toHaveLength(1);
  expect(
    userTextViolations(
      [{ path: CLIENT, text: unwrapping }],
      {},
      { [CLIENT]: 'a test handle' }
    )
  ).toEqual([]);
});

test('an exception that no longer applies is reported', () => {
  expect(userTextViolations([], { [CLIENT]: 'gone' }, {})).toHaveLength(1);
});

test('server code, stories and harnesses are outside the rule', () => {
  const raw = 'sql<{ username: string }>`SELECT 1`';
  for (const path of [
    'libs/example-server-ts/src/rows.ts',
    'libs/example-harness-ts/src/rows.ts',
    'libs/example-client-ts/src/rows.stories.tsx',
  ])
    expect(errors(raw, path)).toEqual([]);
});
