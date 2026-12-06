import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

function withoutFullAppPreload(html: string): string {
  return html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel="(?:modulepreload|preload)"/.test(tag)) return tag;
    if (/\bhref="[^"]*\/(?:opening|main)-[^"]*"/.test(tag)) return '';
    return tag;
  });
}

export function mobileHtml(api: string | undefined): Plugin {
  if (!api || new URL(api).protocol !== 'https:' || new URL(api).origin !== api)
    throw new Error('Mobile bundles require an HTTPS API origin');
  return {
    name: 'local-mobile-document',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = Array.from(
          html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)
        )
          .filter((match) => !/\bsrc\s*=/.test(match[1] ?? ''))
          .map(
            (match) =>
              "'sha256-" +
              createHash('sha256')
                .update(match[2] ?? '')
                .digest('base64') +
              "'"
          );
        const policy = [
          "default-src 'self'",
          "base-uri 'none'",
          "object-src 'none'",
          "form-action 'none'",
          ['script-src', "'self'", "'wasm-unsafe-eval'", ...hashes].join(' '),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: " + api,
          "worker-src 'self' blob:",
          "frame-src 'self'",
          "media-src 'self' blob: data:",
          "connect-src 'self' " + api + ' ' + api.replace(/^https:/, 'wss:'),
        ].join('; ');
        return withoutFullAppPreload(
          html
            .replace(
              '<head>',
              '<head><meta http-equiv="Content-Security-Policy" content="' +
                policy +
                '">'
            )
            .replace(
              /<link[^>]+(?:rel="(?:apple-touch-startup-image|manifest|apple-touch-icon)"|href="\/pwa\/)[^>]*>/g,
              ''
            )
            .replace(
              'shrink-to-fit=no',
              'viewport-fit=cover, interactive-widget=resizes-content'
            )
        );
      },
    },
  };
}
