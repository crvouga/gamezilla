import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  RECONCILIATION_TLA_DIR,
  runTlcPool,
  type Simulation,
  type TlcResult,
} from '@libs/billing-harness-ts/reconciliation-tlc';

export type Check = {
  readonly id: string;
  readonly config: string;
  readonly kind: 'safety' | 'liveness' | 'mutant';
  readonly properties: readonly string[];
  readonly violates?: string;
  readonly violationMessage?: string;
  readonly role?: 'mutant' | 'witness';
  readonly expect: 'pass' | 'violation';
};

export const manifest = JSON.parse(
  readFileSync(join(RECONCILIATION_TLA_DIR, 'manifest.json'), 'utf8')
) as {
  readonly checks: readonly Check[];
  readonly nightly: readonly Check[];
  readonly conformance: {
    readonly witnesses: readonly string[];
    readonly simulation: Simulation;
  };
};

const configs = [
  ...new Set([
    ...manifest.checks.map((check) => check.config),
    ...manifest.conformance.witnesses,
  ]),
];

const pooled = runTlcPool(configs);

export async function pullRequestRun(config: string): Promise<TlcResult> {
  const index = configs.indexOf(config);
  if (index < 0)
    throw new Error(`${config} is not a pull-request configuration`);
  return (await pooled)[index]!;
}
