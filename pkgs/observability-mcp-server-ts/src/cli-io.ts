#!/usr/bin/env bun
// @io-wall-ok — stdio MCP composition root owns process I/O and wall adapters.

import { resolve } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createNodeFsObjectStore } from '@pkgs/object-store-node-fs-server-ts/impl-node-fs';
import { wallNodeFs } from '@pkgs/object-store-node-fs-server-ts/wall-node-fs';
import { NdjsonTraceStore } from '@pkgs/observability-root-shared-ts/ndjson';
import type { TraceStore } from '@pkgs/observability-root-shared-ts/types';

import { createObservabilityMcpServer } from './server';

function artifactStore(path: string): TraceStore {
  const source = resolve(path);
  return new NdjsonTraceStore(
    createNodeFsObjectStore({
      rootDir: source,
      fs: wallNodeFs(),
      layout: 'tree',
    }),
    source
  );
}

function createStore(): TraceStore {
  return artifactStore(process.env['OBS_TRACE_SOURCE'] ?? '.observability');
}

function createServer(): McpServer {
  return createObservabilityMcpServer(createStore());
}

serveStdio(createServer, {
  onerror(error) {
    process.stderr.write(`observability MCP error: ${error.message}\n`);
  },
});
