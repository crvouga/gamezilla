// @io-wall-ok filesystem

import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { TLA_DIR, TLC_WORK_DIR } from './paths';
import { RUN_TIMEOUT_MS, runTool, toolHome } from './tool-run';

export type TlcRun = {
  readonly config: string;
  readonly status: number | null;
  readonly output: string;
  readonly distinctStates: number | null;
};

export function parseDistinctStates(output: string): number | null {
  const states = [...output.matchAll(/(\d[\d,]*) distinct states found/g)].at(
    -1
  );
  return states?.[1] === undefined
    ? null
    : Number(states[1].replaceAll(',', ''));
}

export const NIGHTLY_TLC_TIMEOUT_MS = 30 * 60_000;

export function runTlc(
  config: string,
  timeoutMs = RUN_TIMEOUT_MS
): TlcRun | { readonly error: string } {
  const apalache = toolHome('http:apalache', 'APALACHE_HOME');
  const jar = apalache === null ? '' : join(apalache, 'lib', 'apalache.jar');
  if (!existsSync(jar)) {
    return {
      error:
        'Apalache is not installed: run `mise install` at the repo root (mise.toml pins http:apalache and java)',
    };
  }
  const java = toolHome('java', 'JAVA_HOME');
  mkdirSync(TLC_WORK_DIR, { recursive: true });
  const metadir = mkdtempSync(
    join(TLC_WORK_DIR, `${config.replace(/\.cfg$/, '')}-`)
  );
  try {
    return tlcIn({ java, jar, config, metadir, timeoutMs });
  } finally {
    removeTree(metadir, { whenLocked: 'leave' });
  }
}

function tlcIn(args: {
  readonly java: string | null;
  readonly jar: string;
  readonly config: string;
  readonly metadir: string;
  readonly timeoutMs: number;
}): TlcRun {
  const { java, jar, config, metadir, timeoutMs } = args;
  const result = runTool(
    java === null ? 'java' : join(java, 'bin', 'java'),
    [
      '-Xmx1024m',
      '-XX:+UseParallelGC',
      `-Djava.io.tmpdir=${metadir}`,
      '-cp',
      jar,
      'tlc2.TLC',
      '-deadlock',
      '-lncheck',
      'final',
      '-workers',
      '1',
      '-config',
      config,
      '-metadir',
      metadir,
      'reconcile.tla',
    ],
    { cwd: TLA_DIR, timeoutMs }
  );
  return {
    config,
    status: result.status,
    output: result.output,
    distinctStates: parseDistinctStates(result.output),
  };
}
