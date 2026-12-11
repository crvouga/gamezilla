// @io-wall-ok network filesystem
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const MIME: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
};

const ROBOTS = 'User-agent: *\nAllow: /\n';

function contentType(path: string): string {
  return MIME[extname(path)] ?? 'application/octet-stream';
}

function acceptsGzip(request: IncomingMessage): boolean {
  return String(request.headers['accept-encoding'] ?? '').includes('gzip');
}

function compressible(type: string): boolean {
  return (
    type.startsWith('text/') ||
    type.includes('javascript') ||
    type.includes('json') ||
    type.includes('xml') ||
    type.includes('wasm')
  );
}

type Reply = {
  readonly status: number;
  readonly body: string | Buffer;
  readonly type: string;
  readonly extra?: Readonly<Record<string, string>>;
};

function send(response: ServerResponse, reply: Reply): void {
  const { status, body, type, extra = {} } = reply;
  response.writeHead(status, {
    'content-type': type,
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
    ...extra,
  });
  response.end(body);
}

function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  file: string
): void {
  const type = contentType(file);
  const body = readFileSync(file);
  const hashed = file.includes(`${sep}assets${sep}`);
  const headers: Record<string, string> = {
    'cache-control': hashed
      ? 'public, max-age=31536000, immutable'
      : 'no-store',
  };
  if (compressible(type) && acceptsGzip(request)) {
    headers['content-encoding'] = 'gzip';
    headers['vary'] = 'accept-encoding';
    send(response, {
      status: 200,
      body: gzipSync(body),
      type,
      extra: headers,
    });
    return;
  }
  send(response, { status: 200, body, type, extra: headers });
}

function serveDistRequest(
  root: string,
  request: IncomingMessage,
  response: ServerResponse
): void {
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  if (path === '/robots.txt') {
    send(response, {
      status: 200,
      body: ROBOTS,
      type: 'text/plain; charset=utf-8',
    });
    return;
  }
  if (path === '/api/health') {
    send(response, {
      status: 200,
      body: '{"ok":true}',
      type: 'application/json; charset=utf-8',
    });
    return;
  }
  const relative = normalize(decodeURIComponent(path)).replace(
    /^(\.\.(\/|\\|$))+/,
    ''
  );
  const file = join(root, relative === '' ? 'index.html' : relative);
  const inside = (candidate: string): boolean =>
    candidate === root || candidate.startsWith(`${root}${sep}`);
  const target =
    inside(file) && existsSync(file) && statSync(file).isFile()
      ? file
      : join(root, 'index.html');
  if (!inside(target) || !existsSync(target)) {
    send(response, {
      status: 404,
      body: 'missing',
      type: 'text/plain; charset=utf-8',
    });
    return;
  }
  sendFile(request, response, target);
}

export function startDistServer(dist: string): Promise<{
  readonly url: string;
  readonly close: () => Promise<void>;
}> {
  const root = resolve(dist);
  const server = createServer((request, response) =>
    serveDistRequest(root, request, response)
  );
  return new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('dist server has no port'));
        return;
      }
      ready({
        url: `http://127.0.0.1:${String(address.port)}/`,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}
