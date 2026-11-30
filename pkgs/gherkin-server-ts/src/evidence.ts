import { recordEvidence } from '@pkgs/conformance-server-ts/evidence-store';
import type { Layer } from '@pkgs/conformance-shared-ts/evidence';
import { sha256 } from '@pkgs/conformance-shared-ts/evidence';

export type ScenarioVerdict = {
  readonly reportDir: string;
  readonly packageName: string;
  readonly featureUri: string;
  readonly featureSource: string;
  readonly layer: Layer;
  readonly scenarioName: string;
  readonly variant?: string | undefined;
  readonly status: 'pass' | 'fail';
  readonly detail?: string | undefined;
};

export function scenarioObligationId(
  scenarioName: string,
  variant?: string
): string {
  return variant === undefined
    ? `scenario:${scenarioName}`
    : `scenario:${scenarioName} [${variant}]`;
}

export function recordScenario(verdict: ScenarioVerdict): void {
  recordEvidence(verdict.reportDir, {
    specUri: verdict.featureUri,
    kind: 'behavior',
    specSha256: sha256(verdict.featureSource),
    packageName: verdict.packageName,
    obligations: [
      {
        id: scenarioObligationId(verdict.scenarioName, verdict.variant),
        layer: verdict.layer,
        status: verdict.status,
        ...(verdict.detail === undefined ? {} : { detail: verdict.detail }),
      },
    ],
  });
}
