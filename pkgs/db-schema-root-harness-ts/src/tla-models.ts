// @io-wall-ok filesystem
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { capture } from '@pkgs/os-server-ts/command';
import { FORMAL_ROOT, type Toolchain, WORK_ROOT } from './toolchain';

export const TLA_ROOT = join(FORMAL_ROOT, 'tla');
export const TLA_MODULE = 'mc.tla';

export type TlcOutcome =
  | {
      readonly kind: 'pass';
      readonly generated: number;
      readonly distinct: number;
      readonly output: string;
    }
  | {
      readonly kind: 'violation';
      readonly property: string;
      readonly output: string;
    }
  | { readonly kind: 'error'; readonly output: string };

export const TLC_TIMEOUT_MS = 300_000;
export const NIGHTLY_TLC_TIMEOUT_MS = 30 * 60_000;

const PASS = /Model checking completed\. No error has been found\./;
const VIOLATION =
  /Error: (?:Invariant|Action property) (\w+) is violated\.|Error: (Temporal properties) were violated\./;
const COUNTS = /(\d[\d,]*) states generated, (\d[\d,]*) distinct states found/g;

function count(text: string): number {
  return Number(text.replaceAll(',', ''));
}

export function interpretTlcOutput(output: string): TlcOutcome {
  const violation = VIOLATION.exec(output);
  if (violation !== null) {
    return {
      kind: 'violation',
      property: present(violation[1] ?? violation[2], 'violated TLC property'),
      output,
    };
  }
  if (!PASS.test(output)) return { kind: 'error', output };
  const counts = [...output.matchAll(COUNTS)].at(-1);
  return {
    kind: 'pass',
    generated: count(counts?.[1] ?? '0'),
    distinct: count(counts?.[2] ?? '0'),
    output,
  };
}

export function runTlc(
  toolchain: Toolchain,
  config: string,
  timeoutMs = TLC_TIMEOUT_MS
): TlcOutcome {
  const root = join(WORK_ROOT, 'tlc');
  mkdirSync(root, { recursive: true });
  const metadir = mkdtempSync(join(root, `${config}-`));
  try {
    const result = capture(
      toolchain.java,
      [
        '-Xmx3g',
        '-XX:+UseParallelGC',
        `-Djava.io.tmpdir=${metadir}`,
        '-cp',
        toolchain.apalacheJar,
        'tlc2.TLC',
        '-nowarning',
        '-deadlock',
        '-lncheck',
        'final',
        '-workers',
        '1',
        '-metadir',
        metadir,
        '-config',
        `${config}.cfg`,
        TLA_MODULE,
      ],
      { cwd: TLA_ROOT, timeoutMs }
    );
    return interpretTlcOutput(
      `${result.stdout}${result.stderr}\nexit status: ${String(result.status)}`
    );
  } finally {
    removeTree(metadir, { whenLocked: 'leave' });
  }
}
