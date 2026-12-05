import { present } from '@libs/billing-harness-ts/present-value';
import { readReconciliationManifest } from '@libs/billing-harness-ts/reconciliation-manifest';
import {
  runTlcPool,
  type TlcResult,
} from '@libs/billing-harness-ts/reconciliation-tlc';

export const manifest = readReconciliationManifest();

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
  return present((await pooled)[index], '(await pooled)[index]');
}
