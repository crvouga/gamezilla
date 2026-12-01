// @io-wall-ok filesystem
import { resolve } from 'node:path';

const result = await Bun.build({
  entrypoints: [resolve(import.meta.dirname, '../src/impl-s3.ts')],
  outdir: resolve(import.meta.dirname, '../.cache/browser'),
  target: 'browser',
  format: 'esm',
  external: ['@pkgs/*'],
  minify: true,
});

if (!result.success)
  throw new AggregateError(result.logs, 'S3 browser build failed');
