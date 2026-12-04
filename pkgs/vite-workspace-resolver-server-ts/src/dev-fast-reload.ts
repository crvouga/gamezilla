import type {
  IncomingMessage,
  OutgoingHttpHeader,
  OutgoingHttpHeaders,
  ServerResponse,
} from 'node:http';
import type { HtmlTagDescriptor, Plugin } from 'vite';

const INLINE_SOURCEMAP_MARKER = '//# sourceMappingURL=data:';
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const DEV_CACHE_EPOCH_COOKIE = 'dev_fast_reload_cache_v=2';
const STATIC_BINARY_ASSET_PATTERN =
  /\.(?:woff2|woff|ttf|otf|wasm|png|svg|webp|avif|jpe?g|gif|mp3|ogg|wav)(?:[?#]|$)/i;

export function shouldClearStaleDevCache(req: {
  readonly method?: string | undefined;
  readonly headers: {
    readonly accept?: string | undefined;
    readonly cookie?: string | undefined;
  };
}): boolean {
  if ((req.method ?? 'GET') !== 'GET') return false;
  const accept = req.headers.accept ?? '';
  if (!accept.includes('text/html')) return false;
  const cookie = req.headers.cookie ?? '';
  return !cookie.includes(DEV_CACHE_EPOCH_COOKIE);
}

export function applyStaleDevCacheRecovery(res: {
  getHeader(name: string): number | string | string[] | undefined;
  setHeader(name: string, value: number | string | readonly string[]): unknown;
}): void {
  res.setHeader('Clear-Site-Data', '"cache"');
  const nextCookie = `${DEV_CACHE_EPOCH_COOKIE}; Path=/; SameSite=Lax`;
  const existing = res.getHeader('set-cookie');
  if (existing === undefined) {
    res.setHeader('Set-Cookie', nextCookie);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, nextCookie]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), nextCookie]);
  }
}

export function stripInlineSourceMap(code: string): string {
  const index = code.lastIndexOf(INLINE_SOURCEMAP_MARKER);
  if (index === -1) return code;
  if (index > 0 && code[index - 1] !== '\n') return code;
  const tail = code.slice(index).trimEnd();
  if (tail.includes('\n')) return code;
  return code.slice(0, index);
}

export function isImmutableNodeModulesUrl(url: string): boolean {
  return (
    url.includes('/node_modules/.bun/') && STATIC_BINARY_ASSET_PATTERN.test(url)
  );
}

export function shouldStripDevSourceMap(url: string): boolean {
  return url.includes('/node_modules/') || url.includes('/pkgs/');
}

export function devPreloadTags(
  preloadEntry: string | undefined
): HtmlTagDescriptor[] {
  if (preloadEntry === undefined) return [];
  return [
    {
      tag: 'link',
      attrs: { rel: 'modulepreload', href: preloadEntry },
      injectTo: 'head',
    },
  ];
}

export type DevResponseTarget<TRes> = {
  readonly headersSent: boolean;
  readonly statusCode: number;
  getHeader(name: string): number | string | string[] | undefined;
  setHeader(name: string, value: number | string | readonly string[]): unknown;
  writeHead: {
    (
      statusCode: number,
      statusMessage?: string,
      headers?: OutgoingHttpHeaders | OutgoingHttpHeader[]
    ): TRes;
    (
      statusCode: number,
      headers?: OutgoingHttpHeaders | OutgoingHttpHeader[]
    ): TRes;
  };
  write: ServerResponse['write'];
  end: {
    (cb?: () => void): TRes;
    (chunk: unknown, cb?: () => void): TRes;
    (chunk: unknown, encoding: BufferEncoding, cb?: () => void): TRes;
  };
};

function isJavaScriptResponse<TRes>(res: DevResponseTarget<TRes>): boolean {
  const contentType = String(res.getHeader('content-type') ?? '');
  return (
    res.statusCode === 200 &&
    (contentType.includes('javascript') || contentType.includes('ecmascript'))
  );
}

function toUtf8Text(chunk: unknown): string | null {
  if (typeof chunk === 'string') return chunk;
  if (Buffer.isBuffer(chunk)) return chunk.toString('utf8');
  if (chunk instanceof Uint8Array) return Buffer.from(chunk).toString('utf8');
  return null;
}

function strippedPayload<TRes>(
  res: DevResponseTarget<TRes>,
  chunk: unknown
): string | null {
  if (chunk === undefined || res.headersSent || !isJavaScriptResponse(res)) {
    return null;
  }
  const text = toUtf8Text(chunk);
  if (text === null || !text.includes(INLINE_SOURCEMAP_MARKER)) return null;
  const stripped = stripInlineSourceMap(text);
  return stripped === text ? null : stripped;
}

function applyImmutableCacheHeader<TRes>(
  res: DevResponseTarget<TRes>,
  immutable: boolean
): void {
  if (immutable && !res.headersSent && res.statusCode === 200) {
    res.setHeader('Cache-Control', IMMUTABLE_CACHE_CONTROL);
  }
}

function overrideImmutableHeaders(
  headers: OutgoingHttpHeaders | OutgoingHttpHeader[]
): OutgoingHttpHeaders | OutgoingHttpHeader[] {
  if (Array.isArray(headers)) {
    return [...headers, 'Cache-Control', IMMUTABLE_CACHE_CONTROL];
  }
  const next: OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== 'cache-control') {
      next[key] = value;
    }
  }
  next['Cache-Control'] = IMMUTABLE_CACHE_CONTROL;
  return next;
}

function wrapWriteHead<TRes>(
  res: DevResponseTarget<TRes>,
  immutable: boolean
): DevResponseTarget<TRes>['writeHead'] {
  const originalWriteHead = res.writeHead.bind(res);
  function wrappedWriteHead(
    statusCode: number,
    statusMessage?: string,
    headers?: OutgoingHttpHeaders | OutgoingHttpHeader[]
  ): TRes;
  function wrappedWriteHead(
    statusCode: number,
    headers?: OutgoingHttpHeaders | OutgoingHttpHeader[]
  ): TRes;
  function wrappedWriteHead(
    statusCode: number,
    statusMessageOrHeaders?:
      | string
      | OutgoingHttpHeaders
      | OutgoingHttpHeader[],
    headers?: OutgoingHttpHeaders | OutgoingHttpHeader[]
  ): TRes {
    const rewrite = immutable && statusCode === 200 && !res.headersSent;
    if (typeof statusMessageOrHeaders === 'string') {
      if (rewrite && headers !== undefined) {
        return originalWriteHead(
          statusCode,
          statusMessageOrHeaders,
          overrideImmutableHeaders(headers)
        );
      }
      if (rewrite) res.setHeader('Cache-Control', IMMUTABLE_CACHE_CONTROL);
      return originalWriteHead(statusCode, statusMessageOrHeaders, headers);
    }
    if (rewrite && statusMessageOrHeaders !== undefined) {
      return originalWriteHead(
        statusCode,
        overrideImmutableHeaders(statusMessageOrHeaders)
      );
    }
    if (rewrite) res.setHeader('Cache-Control', IMMUTABLE_CACHE_CONTROL);
    return originalWriteHead(statusCode, statusMessageOrHeaders);
  }
  return wrappedWriteHead;
}

function wrapWrite<TRes>(
  res: DevResponseTarget<TRes>,
  immutable: boolean
): ServerResponse['write'] {
  const originalWrite = res.write.bind(res);
  function wrappedWrite(
    chunk: unknown,
    cb?: (error: Error | null | undefined) => void
  ): boolean;
  function wrappedWrite(
    chunk: unknown,
    encoding: BufferEncoding,
    cb?: (error: Error | null | undefined) => void
  ): boolean;
  function wrappedWrite(
    chunk: unknown,
    encoding?: BufferEncoding | ((error: Error | null | undefined) => void),
    cb?: (error: Error | null | undefined) => void
  ): boolean {
    applyImmutableCacheHeader(res, immutable);
    if (typeof encoding === 'function') return originalWrite(chunk, encoding);
    if (encoding !== undefined) return originalWrite(chunk, encoding, cb);
    return originalWrite(chunk, cb);
  }
  return wrappedWrite;
}

function wrapEnd<TRes>(
  res: DevResponseTarget<TRes>,
  immutable: boolean,
  stripMap: boolean
): DevResponseTarget<TRes>['end'] {
  const originalEnd = res.end.bind(res);
  function wrappedEnd(cb?: () => void): TRes;
  function wrappedEnd(chunk: unknown, cb?: () => void): TRes;
  function wrappedEnd(
    chunk: unknown,
    encoding: BufferEncoding,
    cb?: () => void
  ): TRes;
  function wrappedEnd(
    chunk?: unknown,
    encoding?: BufferEncoding | (() => void),
    cb?: () => void
  ): TRes {
    applyImmutableCacheHeader(res, immutable);
    const stripped = stripMap ? strippedPayload(res, chunk) : null;
    if (stripped !== null) {
      res.setHeader('Content-Length', Buffer.byteLength(stripped, 'utf8'));
      const callback = typeof encoding === 'function' ? encoding : cb;
      return originalEnd(stripped, 'utf8', callback);
    }
    if (typeof encoding === 'function') return originalEnd(chunk, encoding);
    if (encoding !== undefined) return originalEnd(chunk, encoding, cb);
    return originalEnd(chunk, cb);
  }
  return wrappedEnd;
}

export function patchDevResponse<TRes extends DevResponseTarget<TRes>>(
  req: Pick<IncomingMessage, 'url'>,
  res: TRes
): void {
  const url = req.url ?? '';
  const immutable = isImmutableNodeModulesUrl(url);
  const stripMap = shouldStripDevSourceMap(url);
  if (immutable) {
    res.writeHead = wrapWriteHead(res, immutable);
    res.write = wrapWrite(res, immutable);
  }
  res.end = wrapEnd(res, immutable, stripMap);
}

export type DevFastReloadOptions = {
  readonly preloadEntry?: string;
};

export function devFastReload(options?: DevFastReloadOptions): Plugin {
  return {
    name: 'dev-fast-reload',
    apply: 'serve',
    transformIndexHtml(): HtmlTagDescriptor[] {
      return devPreloadTags(options?.preloadEntry);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (shouldClearStaleDevCache(req)) {
          applyStaleDevCacheRecovery(res);
        }
        const url = req.url ?? '';
        if (isImmutableNodeModulesUrl(url) || shouldStripDevSourceMap(url)) {
          patchDevResponse(req, res);
        }
        next();
      });
    },
  };
}
