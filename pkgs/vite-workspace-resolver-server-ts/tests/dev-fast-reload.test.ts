import { describe, expect, test } from 'bun:test';
import type { OutgoingHttpHeader, OutgoingHttpHeaders } from 'node:http';
import {
  applyStaleDevCacheRecovery,
  type DevResponseTarget,
  devFastReload,
  devPreloadTags,
  isImmutableNodeModulesUrl,
  patchDevResponse,
  shouldClearStaleDevCache,
  shouldStripDevSourceMap,
  stripInlineSourceMap,
} from '../src/dev-fast-reload';

interface FakeDevResponse extends DevResponseTarget<FakeDevResponse> {
  headersSent: boolean;
  statusCode: number;
  readonly headers: Map<string, number | string | string[]>;
  readonly chunks: string[];
}

function normalizeHeaderValue(
  value: number | string | readonly string[]
): number | string | string[] {
  if (typeof value === 'string' || typeof value === 'number') return value;
  return Array.from(value);
}

function recordHeaders(
  target: Map<string, number | string | string[]>,
  headers: OutgoingHttpHeaders | OutgoingHttpHeader[] | undefined
): void {
  if (headers === undefined || Array.isArray(headers)) return;
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) {
      target.set(key.toLowerCase(), normalizeHeaderValue(value));
    }
  }
}

function createFakeDevResponse(statusCode = 200): FakeDevResponse {
  const headers = new Map<string, number | string | string[]>();
  const chunks: string[] = [];
  const res: FakeDevResponse = {
    headersSent: false,
    statusCode,
    headers,
    chunks,
    getHeader(name) {
      return headers.get(name.toLowerCase());
    },
    setHeader(name, value) {
      if (res.headersSent) {
        throw new Error('Cannot set headers after they are sent to the client');
      }
      headers.set(name.toLowerCase(), normalizeHeaderValue(value));
      return res;
    },
    writeHead(
      code: number,
      msgOrHeaders?: string | OutgoingHttpHeaders | OutgoingHttpHeader[],
      extraHeaders?: OutgoingHttpHeaders | OutgoingHttpHeader[]
    ) {
      res.statusCode = code;
      recordHeaders(
        headers,
        typeof msgOrHeaders === 'string' ? extraHeaders : msgOrHeaders
      );
      res.headersSent = true;
      return res;
    },
    write(chunk: unknown) {
      res.headersSent = true;
      if (chunk !== undefined) chunks.push(String(chunk));
      return true;
    },
    end(chunk?: unknown) {
      res.headersSent = true;
      if (chunk !== undefined && typeof chunk !== 'function') {
        chunks.push(String(chunk));
      }
      return res;
    },
  };
  return res;
}

describe('devFastReload URL and sourcemap helpers', () => {
  test('strips trailing inline base64 sourcemaps while preserving code and literals', () => {
    const body = 'export const x = 1;\n';
    const withMap = `${body}//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozfQ==`;
    const literal =
      'const marker = "//# sourceMappingURL=data:";\nexport default marker;\n';
    expect(stripInlineSourceMap(withMap)).toBe(body);
    expect(stripInlineSourceMap(body)).toBe(body);
    expect(stripInlineSourceMap(literal)).toBe(literal);
  });

  test('marks only static binary assets in the Bun store immutable, never transformed JS modules', () => {
    expect(
      isImmutableNodeModulesUrl(
        '/@fs/repo/node_modules/.bun/@fontsource-variable+nunito-sans@5.3.0/files/font.woff2'
      )
    ).toBe(true);
    expect(
      isImmutableNodeModulesUrl(
        '/@fs/repo/node_modules/.bun/@sqlite.org+sqlite-wasm@3.51.2/sqlite3.wasm'
      )
    ).toBe(true);
    expect(
      isImmutableNodeModulesUrl(
        '/@fs/repo/node_modules/.bun/@solidjs+router@2.0.1/dist/index.jsx'
      )
    ).toBe(false);
    expect(
      isImmutableNodeModulesUrl('/node_modules/.vite/deps/zod.js?v=123')
    ).toBe(false);
    expect(isImmutableNodeModulesUrl('/src/main.tsx')).toBe(false);
  });

  test('strips dev sourcemaps only from node_modules and framework pkgs', () => {
    expect(shouldStripDevSourceMap('/node_modules/.vite/deps/zod.js')).toBe(
      true
    );
    expect(
      shouldStripDevSourceMap('/@fs/repo/pkgs/ui-root-client-ts/src/index.ts')
    ).toBe(true);
    expect(
      shouldStripDevSourceMap('/@fs/repo/libs/spaces-client-ts/src/spaces.tsx')
    ).toBe(false);
    expect(shouldStripDevSourceMap('/src/main.tsx')).toBe(false);
  });

  test('injects a modulepreload tag for the dynamic entry in serve mode', () => {
    const plugin = devFastReload({ preloadEntry: '/src/main.tsx' });
    expect(plugin.apply).toBe('serve');
    expect(devPreloadTags('/src/main.tsx')).toEqual([
      {
        tag: 'link',
        attrs: { rel: 'modulepreload', href: '/src/main.tsx' },
        injectTo: 'head',
      },
    ]);
    expect(devPreloadTags(undefined)).toEqual([]);
  });
});

describe('patchDevResponse', () => {
  const fontUrl =
    '/@fs/repo/node_modules/.bun/@fontsource-variable+nunito-sans@5.3.0/files/font.woff2';

  test('streams static assets via writeHead and write without ERR_HTTP_HEADERS_SENT', () => {
    const res = createFakeDevResponse();
    patchDevResponse({ url: fontUrl }, res);
    res.writeHead(200, {
      'Cache-Control': 'no-cache',
      'Content-Type': 'font/woff2',
    });
    res.write('chunk-1-');
    res.write('chunk-2');
    res.end();
    expect(res.getHeader('cache-control')).toBe(
      'public, max-age=31536000, immutable'
    );
    expect(res.chunks.join('')).toBe('chunk-1-chunk-2');
  });

  test('streams without writeHead without ERR_HTTP_HEADERS_SENT on end', () => {
    const res = createFakeDevResponse();
    patchDevResponse({ url: fontUrl }, res);
    res.write('chunk-1-');
    res.end('chunk-2');
    expect(res.getHeader('cache-control')).toBe(
      'public, max-age=31536000, immutable'
    );
    expect(res.chunks.join('')).toBe('chunk-1-chunk-2');
  });

  test('strips inline sourcemaps on JS modules without making them immutable', () => {
    const res = createFakeDevResponse();
    patchDevResponse(
      {
        url: '/@fs/repo/node_modules/.bun/@solidjs+router@2.0.1/dist/index.jsx',
      },
      res
    );
    res.setHeader('Content-Type', 'text/javascript');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(
      'export const z = 1;\n//# sourceMappingURL=data:application/json;base64,e30='
    );
    expect(res.chunks.join('')).toBe('export const z = 1;\n');
    expect(res.getHeader('content-length')).toBe(20);
    expect(res.getHeader('cache-control')).toBe('no-cache');
  });

  test('does not mark non-200 responses immutable', () => {
    const res = createFakeDevResponse(304);
    patchDevResponse({ url: fontUrl }, res);
    res.writeHead(304, { 'Cache-Control': 'no-cache' });
    res.end();
    expect(res.getHeader('cache-control')).toBe('no-cache');
  });
});

describe('stale dev cache recovery', () => {
  test('triggers once on HTML navigation lacking the current cache epoch cookie', () => {
    expect(
      shouldClearStaleDevCache({
        method: 'GET',
        headers: { accept: 'text/html,application/xhtml+xml' },
      })
    ).toBe(true);
    expect(
      shouldClearStaleDevCache({
        method: 'GET',
        headers: {
          accept: 'text/html',
          cookie: 'dev_fast_reload_cache_v=2',
        },
      })
    ).toBe(false);
    expect(
      shouldClearStaleDevCache({
        method: 'GET',
        headers: { accept: 'application/javascript' },
      })
    ).toBe(false);
    expect(
      shouldClearStaleDevCache({
        method: 'POST',
        headers: { accept: 'text/html' },
      })
    ).toBe(false);
  });

  test('sets Clear-Site-Data for cache and preserves existing Set-Cookie headers', () => {
    const res = createFakeDevResponse();
    res.setHeader('Set-Cookie', 'session=abc');
    applyStaleDevCacheRecovery(res);
    expect(res.getHeader('clear-site-data')).toBe('"cache"');
    expect(res.getHeader('set-cookie')).toEqual([
      'session=abc',
      'dev_fast_reload_cache_v=2; Path=/; SameSite=Lax',
    ]);
  });
});
