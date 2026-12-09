// @io-wall-ok clock process environment
import { spawn } from 'node:child_process';
import { join } from 'node:path';

import { withForcedColorEnv } from '@pkgs/os-shared-ts/force-color-env';
import { readPackageScripts } from './package-scripts';
import { owningPackagePath, testFileCommand } from './test-file-command';

export type FileRunResult = {
  readonly file: string;
  readonly code: number;
  readonly durationMs: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type RunPbtFileArgs = {
  readonly repoRoot: string;
  readonly file: string;
  readonly seed: number;
  readonly numRuns: number;
  readonly sampleInterruptMs: number;
};

function collectStream(stream: NodeJS.ReadableStream | null): Promise<string> {
  if (stream === null) return Promise.resolve('');
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    stream.on('error', reject);
  });
}

export function runPbtFile(args: RunPbtFileArgs): Promise<FileRunResult> {
  const packagePath = owningPackagePath(args.file);
  const scripts = readPackageScripts(
    join(args.repoRoot, packagePath, 'package.json')
  );
  const testScript = scripts['test'];
  if (testScript === undefined)
    throw new Error(`${packagePath} does not declare a test script`);
  const command = testFileCommand(args.file, testScript, {
    minTimeoutMs: args.sampleInterruptMs,
  });
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn('bun', command.argv, {
      cwd: join(args.repoRoot, command.packagePath),
      env: withForcedColorEnv({
        ...process.env,
        FC_SEED: String(args.seed),
        PBT_RANDOM: '0',
        PBT_NUM_RUNS: String(args.numRuns),
        PBT_SAMPLE_INTERRUPT_MS: String(args.sampleInterruptMs),
      }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdoutP = collectStream(child.stdout);
    const stderrP = collectStream(child.stderr);
    child.on('close', (code) => {
      void (async () => {
        const [stdout, stderr] = await Promise.all([stdoutP, stderrP]);
        resolve({
          file: args.file,
          code: code ?? 1,
          durationMs: Date.now() - started,
          stdout,
          stderr,
        });
      })();
    });
  });
}
