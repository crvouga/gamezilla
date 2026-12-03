import { transformAsync } from '@babel/core';
import linguiMacroPlugin, {
  type LinguiPluginOpts,
} from '@lingui/babel-plugin-lingui-macro';
import type { LinguiConfigNormalized } from '@lingui/conf';
import type { Plugin } from 'vite';
import { allowStackTracesOnAnyObject } from './stack-trace-any-object.ts';

export type LinguiMacroOptions = LinguiPluginOpts & {
  readonly linguiConfig: LinguiConfigNormalized;
};

const JSX_MODULE = /\.[cm]?[jt]sx(?:\?|$)/;

export function linguiMacroPackages(
  config: LinguiConfigNormalized
): readonly string[] {
  return [...config.macro.corePackage, ...config.macro.jsxPackage];
}

export function linguiMacro(options: LinguiMacroOptions): Plugin {
  const packages = linguiMacroPackages(options.linguiConfig);
  allowStackTracesOnAnyObject();
  return {
    name: 'lingui-macro',
    enforce: 'pre',
    transform: {
      filter: {
        id: JSX_MODULE,
        code: { include: [...packages] },
      },
      async handler(code, id) {
        if (!packages.some((name) => code.includes(name))) return null;
        const filename = id.split('?', 1)[0] ?? id;
        const result = await transformAsync(code, {
          filename,
          babelrc: false,
          configFile: false,
          sourceMaps: true,
          parserOpts: {
            plugins: [
              'jsx',
              'decorators',
              ...(/\.[cm]?tsx$/.test(filename)
                ? (['typescript'] as const)
                : []),
            ],
          },
          plugins: [[linguiMacroPlugin, options]],
        });
        if (result?.code == null) return null;
        return { code: result.code, map: result.map ?? null };
      },
    },
  };
}
