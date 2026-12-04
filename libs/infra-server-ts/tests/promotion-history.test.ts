import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  liveRelease,
  parseCrons,
  type RecordedDeployment,
  sameCrons,
} from '@libs/infra-server-ts/promotion';
import {
  list,
  optional,
  parseShape,
  shape,
  text,
} from '@libs/infra-server-ts/wire-shape';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const wranglerTriggers = shape({
  triggers: optional(shape({ crons: optional(list(text)) })),
});

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);

function minuteStamps(prefix: string): () => string {
  let minute = 0;
  return () => {
    minute += 1;
    return `${prefix}${String(minute).padStart(2, '0')}:00Z`;
  };
}

const nextCreatedOn = minuteStamps('2026-12-01T00:');
function deployed(versionId: string, message?: string): RecordedDeployment {
  return {
    created_on: nextCreatedOn(),
    versions: [{ version_id: versionId, percentage: 100 }],
    annotations: message === undefined ? {} : { 'workers/message': message },
  };
}

test('an empty history has no live release', () => {
  expect(liveRelease([])).toEqual({ versionId: undefined, commit: undefined });
});

test('the live commit is the message of the deployment that released the live version', () => {
  expect(liveRelease([deployed(A, SHA_A), deployed(B, SHA_B)])).toEqual({
    versionId: B,
    commit: SHA_B,
  });
});

test('a rolled-back production reports the commit its version originally shipped with', () => {
  const history = [
    deployed(A, SHA_A),
    deployed(B, SHA_B),
    deployed(A, `rollback: ${SHA_B} failed its smoke check`),
  ];
  expect(liveRelease(history)).toEqual({ versionId: A, commit: SHA_A });
});

test('a manual rollback message is never mistaken for a commit', () => {
  const history = [
    deployed(A, SHA_A),
    deployed(B, SHA_B),
    deployed(A, `rollback from ${B} to ${A}`),
  ];
  expect(liveRelease(history).commit).toBe(SHA_A);
});

test('a version redeployed after other versions keeps its own commit', () => {
  const history = [
    deployed(A, SHA_A),
    deployed(B, SHA_B),
    deployed(C, SHA_C),
    deployed(B, 'rollback from C to B'),
  ];
  expect(liveRelease(history)).toEqual({ versionId: B, commit: SHA_B });
});

test('the newest deployment of the live version names its commit', () => {
  const history = [deployed(A, SHA_A), deployed(B, SHA_B), deployed(A, SHA_C)];
  expect(liveRelease(history).commit).toBe(SHA_C);
});

test('a live version no deployment names yields no commit, so promotion decides on the relation alone', () => {
  expect(liveRelease([deployed(A), deployed(B, 'by hand')])).toEqual({
    versionId: B,
    commit: undefined,
  });
});

test('the listing order does not matter', () => {
  const history = [deployed(A, SHA_A), deployed(B, SHA_B), deployed(C, SHA_C)];
  assertProperty(
    'live release is order independent',
    fc.property(fc.shuffledSubarray(history, { minLength: 3 }), (shuffled) => {
      const live = liveRelease(shuffled);
      return live.versionId === C && live.commit === SHA_C;
    })
  );
});

test('crons come from the triggers table only', () => {
  expect(
    parseCrons('name = "x"\n[triggers]\ncrons = ["* * * * *", "0 1 * * *"]\n')
  ).toEqual(['* * * * *', '0 1 * * *']);
  expect(parseCrons('crons = ["9 9 * * *"]\n[triggers]\n')).toEqual([]);
  expect(
    parseCrons('[triggers]\n[observability]\ncrons = ["9 9 * * *"]')
  ).toEqual([]);
  expect(parseCrons('name = "x"')).toEqual([]);
});

test('the committed worker declares the crons the parser reads', () => {
  const toml = readFileSync(
    join(import.meta.dirname, '../../../apps/product-ts/wrangler.toml'),
    'utf8'
  );
  const declared = parseShape(
    wranglerTriggers,
    Bun.TOML.parse(toml),
    'wrangler.toml'
  ).triggers?.crons;
  expect(parseCrons(toml)).toEqual(declared ?? []);
});

test('an empty cron entry is refused', () => {
  expect(() => parseCrons('[triggers]\ncrons = [""]')).toThrow('non-empty');
});

test('cron comparison ignores order and repeats', () => {
  expect(sameCrons(['b', 'a'], ['a', 'b', 'a'])).toBe(true);
  expect(sameCrons(['a'], ['a', 'b'])).toBe(false);
  expect(sameCrons([], [])).toBe(true);
});
