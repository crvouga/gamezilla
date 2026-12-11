// @io-wall-ok filesystem

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { TLA_DIR, TLC_WORK_DIR } from './paths';
import { runTool, toolHome } from './tool-run';

export type TlcRun = {
  readonly config: string;
  readonly status: number | null;
  readonly output: string;
  readonly distinctStates: number | null;
};

export function parseDistinctStates(output: string): number | null {
  const states = /(\d[\d,]*) distinct states found/.exec(output);
  return states?.[1] === undefined
    ? null
    : Number(states[1].replaceAll(',', ''));
}

export function runTlc(
  module: string,
  config: string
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
  const metadir = join(
    TLC_WORK_DIR,
    `${module.replace(/\.tla$/, '')}-${config.replace(/\.cfg$/, '')}`
  );
  mkdirSync(metadir, { recursive: true });
  const result = runTool(
    java === null ? 'java' : join(java, 'bin', 'java'),
    [
      '-Xmx1024m',
      '-XX:+UseParallelGC',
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
      module,
    ],
    { cwd: TLA_DIR }
  );
  return {
    config,
    status: result.status,
    output: result.output,
    distinctStates: parseDistinctStates(result.output),
  };
}
