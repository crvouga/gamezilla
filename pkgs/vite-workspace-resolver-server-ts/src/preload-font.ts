import type { HtmlTagDescriptor, Plugin } from 'vite';

type BundleOutput = {
  readonly type: 'chunk' | 'asset';
  readonly fileName: string;
};

/**
 * `<link rel="preload">` tags for the emitted font files whose names match
 * `pattern`, so the browser fetches them with the document rather than after
 * the stylesheet that declares them has parsed.
 */
export function fontPreloadTags(args: {
  readonly bundle: Readonly<Record<string, BundleOutput>>;
  readonly pattern: RegExp;
  readonly base: string;
}): HtmlTagDescriptor[] {
  return Object.values(args.bundle)
    .filter(
      (output) =>
        output.type === 'asset' &&
        output.fileName.endsWith('.woff2') &&
        args.pattern.test(output.fileName)
    )
    .map((output) => ({
      tag: 'link',
      attrs: {
        rel: 'preload',
        as: 'font',
        type: 'font/woff2',
        crossorigin: true,
        href: `${args.base}${output.fileName}`,
      },
      injectTo: 'head' as const,
    }));
}

/**
 * Build plugin: `index.html` preloads the font files matching `pattern`
 * (a subset the first screen paints, such as the Latin heading face).
 */
export function preloadFont(pattern: RegExp): Plugin {
  let base = '/';
  return {
    name: 'preload-font',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (ctx.bundle === undefined) return [];
        return fontPreloadTags({ bundle: ctx.bundle, pattern, base });
      },
    },
  };
}
