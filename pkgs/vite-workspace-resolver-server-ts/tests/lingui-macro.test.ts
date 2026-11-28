import { resolve } from 'node:path';
import { expect, test } from 'bun:test';
import { getConfig } from '@lingui/conf';
import {
  linguiMacro,
  linguiMacroPackages,
} from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';

const linguiConfig = getConfig({
  configPath: resolve(import.meta.dirname, '../../../lingui.solid.config.ts'),
});

type Handler = (
  code: string,
  id: string
) => Promise<{ code: string } | null>;

function transform(code: string, id: string) {
  const hook = linguiMacro({ descriptorFields: 'all', linguiConfig })
    .transform as { handler: Handler };
  return hook.handler(code, id);
}

test('compiles a macro in a TSX module and keeps its JSX for Solid', async () => {
  const result = await transform(
    [
      "import { t } from '@lingui/core/macro';",
      'export const Hello = (props: { name: string }) => <p>{t`Hello ${props.name}`}</p>;',
    ].join('\n'),
    '/repo/libs/x/src/hello.tsx'
  );
  expect(result?.code).not.toContain('@lingui/core/macro');
  expect(result?.code).toContain('i18n._');
  expect(result?.code).toContain('message: "Hello {0}"');
  expect(result?.code).toContain('<p>');
});

test('leaves a module that imports no macro untouched', async () => {
  const result = await transform(
    'export const Plain = () => <p>plain</p>;',
    '/repo/libs/x/src/plain.tsx'
  );
  expect(result).toBeNull();
});

test('recognises every macro package the Lingui config names', () => {
  expect(linguiMacroPackages(linguiConfig)).toEqual([
    '@lingui/core/macro',
    '@pkgs/lingui-solid-client-ts/macro',
  ]);
});
