// @io-wall-ok
import { expect, test } from 'bun:test';
import { join } from 'node:path';

type TurboConfig = {
  readonly tasks: Readonly<
    Record<string, { readonly inputs?: readonly string[] }>
  >;
};

// regression: permissions-harness-spec-inputs-unhashed
test('the specs the permission tests read are inputs of their test task', async () => {
  const config = (await Bun.file(
    join(import.meta.dir, '../turbo.json')
  ).json()) as TurboConfig;
  expect(config.tasks['test']?.inputs).toEqual(
    expect.arrayContaining([
      '$TURBO_EXTENDS$',
      '$TURBO_ROOT$/specs/conformance.yaml',
      '$TURBO_ROOT$/specs/*/*.dmn',
    ])
  );
});
