import { transformAsync } from '@babel/core';
import linguiMacroPlugin, {
  type LinguiPluginOpts,
} from '@lingui/babel-plugin-lingui-macro';
import type { LinguiConfigNormalized } from '@lingui/conf';
import type { Plugin } from 'vite';

export type LinguiMacroOptions = LinguiPluginOpts & {
  readonly linguiConfig: LinguiConfigNormalized;
};

const JSX_MODULE = /\.[cm]?[jt]sx(?:\?|$)/;

/** The import sources the Lingui macro rewrites; nothing else changes. */
export function linguiMacroPackages(
  config: LinguiConfigNormalized
): readonly string[] {
  return [...config.macro.corePackage, ...config.macro.jsxPackage];
}

/**
 * Compiles Lingui macros in `.tsx` / `.jsx` modules before Solid lowers the
 * JSX. Babel runs only on modules that import a macro package: handing the
 * macro to `solid({ babel })` instead runs a Babel pass over every JSX module,
 * which is most of the dev server's transform time.
 */
export function linguiMacro(options: LinguiMacroOptions): Plugin {
  const packages = linguiMacroPackages(options.linguiConfig);
  return {
    name: 'lingui-macro',
    enforce: 'pre',
    transform: {
      filter: {
        id: { include: JSX_MODULE, exclude: /[\\/]node_modules[\\/]/ },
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
              ...(/\.[cm]?tsx$/.test(filename) ? (['typescript'] as const) : []),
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
