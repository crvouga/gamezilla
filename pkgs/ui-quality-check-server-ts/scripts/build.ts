// @io-wall-ok filesystem
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

removeTree('dist');
const result = await Bun.build({
  entrypoints: ['src/api.ts', 'src/cli.ts'],
  outdir: 'dist',
  target: 'node',
  format: 'esm',
  splitting: true,
  external: ['sharp', 'ffmpeg-static', 'onnxruntime-node'],
  sourcemap: 'linked',
});
if (!result.success)
  throw new AggregateError(result.logs, 'ui-quality-check build failed');
