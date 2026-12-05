import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { getConfig } from '@lingui/conf';
import {
  linguiMacro,
  linguiMacroPackages,
} from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';
import type { Plugin } from 'vite';

const linguiConfig = getConfig({
  configPath: resolve(import.meta.dirname, '../../../lingui.solid.config.ts'),
});

type Handler = (code: string, id: string) => Promise<{ code: string } | null>;

type TransformHook = {
  readonly filter: {
    readonly id: RegExp;
    readonly code: { readonly include: readonly string[] };
  };
  readonly handler: Handler;
};

function isTransformHook(hook: unknown): hook is TransformHook {
  return (
    typeof hook === 'object' &&
    hook !== null &&
    'filter' in hook &&
    'handler' in hook &&
    typeof hook.handler === 'function'
  );
}

function transformHook(plugin: Plugin): TransformHook {
  const hook: unknown = plugin.transform;
  if (!isTransformHook(hook))
    throw new Error('linguiMacro exposes no object transform hook');
  return hook;
}

function transform(code: string, id: string) {
  return transformHook(
    linguiMacro({ descriptorFields: 'all', linguiConfig })
  ).handler(code, id);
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

test('compiles aliased Solid macros, Trans and useLingui, and keeps message text', async () => {
  const result = await transform(
    [
      'import {',
      '  Trans as T,',
      '  useLingui as useL,',
      '} from "@pkgs/lingui-solid-client-ts/macro";',
      'export const Card = () => {',
      '  const { t: tr } = useL();',
      '  return <T>Hello <b>{tr`world`}</b></T>;',
      '};',
    ].join('\n'),
    '/repo/libs/x/src/card.tsx?v=1'
  );
  expect(result?.code).not.toContain('lingui-solid-client-ts/macro');
  expect(result?.code).toContain('@pkgs/lingui-solid-client-ts/runtime');
  expect(result?.code).toContain('message: "Hello <0>{0}</0>"');
  expect(result?.code).toContain('message: "world"');
});

test('compiles a macro in a JSX module', async () => {
  const result = await transform(
    [
      "import { t as translate } from '@lingui/core/macro';",
      'export const label = () => <i>{translate`Label`}</i>;',
    ].join('\n'),
    '/repo/libs/x/src/label.jsx'
  );
  expect(result?.code).not.toContain('@lingui/core/macro');
  expect(result?.code).toContain('message: "Label"');
});

test('hands Vite a filter that selects exactly the JSX modules naming a macro package', () => {
  const hook = transformHook(
    linguiMacro({ descriptorFields: 'all', linguiConfig })
  );
  for (const id of ['/a.tsx', '/a.jsx', '/a.mtsx', '/a.tsx?import']) {
    expect(hook.filter.id.test(id)).toBe(true);
  }
  for (const id of ['/a.ts', '/a.css', '/a.tsx.map']) {
    expect(hook.filter.id.test(id)).toBe(false);
  }
  expect(hook.filter.code.include).toEqual(linguiMacroPackages(linguiConfig));
});

// regression: babel-stack-rewriter-breaks-vite-import
test('after a transform, objects that only inherit from Error still capture stacks', async () => {
  await transform(
    "import { t } from '@lingui/core/macro';\nexport const a = t`A`;",
    '/repo/libs/x/src/a.tsx'
  );
  const inheritsFromError: object = Object.create(new Error('prototype error'));
  expect(() => Error.captureStackTrace(inheritsFromError)).not.toThrow();
  expect(await import('vite')).toHaveProperty('createServer');
});
