import { expect, test } from 'bun:test';
import { normalizePgPhysical } from '@pkgs/db-schema-root-shared-ts/type-map';

test('a declared real matches its Postgres catalog type without a false migration', () => {
  expect(normalizePgPhysical('float8')).toBe(
    normalizePgPhysical('double precision')
  );
  expect(normalizePgPhysical('float4')).not.toBe(
    normalizePgPhysical('double precision')
  );
});
