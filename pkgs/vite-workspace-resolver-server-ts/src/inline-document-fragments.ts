// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';

export function inlineDocumentImages(source: string, file: string): string {
  return source.replace(
    /\bsrc="(\.{1,2}\/[^"?#]+\.webp)\?inline"/g,
    (_attribute, relative: string) => {
      const bytes = readFileSync(resolve(dirname(file), relative));
      return `src="data:image/webp;base64,${bytes.toString('base64')}"`;
    }
  );
}

export type InlineDocumentFragmentOptions = {
  readonly bootScript?: string;
};

export function inlineDocumentFragments(
  files: Readonly<Record<string, string>>,
  renderCss: (css: string) => string,
  options?: InlineDocumentFragmentOptions
) {
  const bootTag =
    options?.bootScript !== undefined
      ? `<script>${options.bootScript}</script>`
      : '';
  return {
    name: 'inline-document-fragments',
    transformIndexHtml: {
      order: 'pre',
      handler: (html: string) =>
        html.replace(
          /<template data-fragment="([a-z0-9-]+\.(?:css|html))"><\/template>/g,
          (_, name: string) => {
            const file = files[name];
            if (file === undefined)
              throw new Error(`Unknown document fragment: ${name}`);
            const source = readFileSync(file, 'utf8');
            return name.endsWith('.css')
              ? `${bootTag}<style>${renderCss(source)}</style>`
              : inlineDocumentImages(source, file);
          }
        ),
    },
  } satisfies Plugin;
}
