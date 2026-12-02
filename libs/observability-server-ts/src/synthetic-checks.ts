import { technicalName } from '@libs/product-identity-shared-ts/technical-names';
import type { MetricContract } from '@pkgs/observability-root-shared-ts/metric-contract';
import { otlpGaugeRequest } from '@pkgs/observability-root-shared-ts/otlp-gauge';

export const SYNTHETIC_CHECKS = [
  'auth.sign-in',
  'battleship.battleship-health',
  'billing.payments',
  'connect-four.connect-four-health',
  'feedback.receiving-bug-reports',
  'journeys.back-from-quoridor',
  'journeys.battleship-game',
  'journeys.chess-puzzle-history',
  'journeys.connect-four-game',
  'journeys.critical-journeys',
  'journeys.every-screen-opening',
  'journeys.first-opening',
  'journeys.game-session',
  'journeys.hearts-first-trick',
  'journeys.hearts-start',
  'journeys.join-and-offline',
  'journeys.light-cycles-start',
  'journeys.multiplayer-game',
  'journeys.numberlink-packs',
  'journeys.pong-game',
  'journeys.quoridor-game',
  'journeys.recover-game-session',
  'journeys.reopening',
  'journeys.return-to-quoridor',
  'journeys.sokoban-packs',
  'journeys.word-tiles-start',
  'profile.finding-a-person',
  'quoridor.quoridor-health',
  'runtime.connected-services',
  'runtime.data-copies',
  'runtime.declared-environment',
  'runtime.reaching-the-app',
  'runtime.request-records',
  'runtime.serving-people',
  'runtime.stored-files',
  'spaces.live-updates',
  'spaces.spaces',
] as const;

export const RESTORE_DRILL_CHECK = 'runtime.restoring-a-copy';

export const RECORDED_CHECKS = [
  ...SYNTHETIC_CHECKS,
  RESTORE_DRILL_CHECK,
] as const;
export type RecordedCheck = (typeof RECORDED_CHECKS)[number];

export type SyntheticCheck = (typeof SYNTHETIC_CHECKS)[number];

export const SYNTHETIC_CHECK_DIMENSION = 'app.synthetic.check';

export const SYNTHETIC_CHECK_METRIC: MetricContract = {
  name: 'synthetic.check.result',
  description:
    'One sample per live feature per Health run: 1 when every scenario it decided passed, 0 when any failed or it decided none',
  type: 'gauge',
  unit: '{result}',
  dimensions: { [SYNTHETIC_CHECK_DIMENSION]: RECORDED_CHECKS },
  environmentScoped: true,
};

const SYNTHETIC_CHECK_NAMES: ReadonlySet<string> = new Set<string>(
  SYNTHETIC_CHECKS
);

function isSyntheticCheck(name: string): name is SyntheticCheck {
  return SYNTHETIC_CHECK_NAMES.has(name);
}

export function checkOfFeature(featureUri: string): SyntheticCheck | null {
  const match = /^specs\/([a-z0-9-]+)\/([a-z0-9-]+)\.feature$/.exec(featureUri);
  if (match === null) return null;
  const name = `${match[1] ?? ''}.${match[2] ?? ''}`;
  return isSyntheticCheck(name) ? name : null;
}

export type FeatureVerdict = {
  readonly featureUri: string;
  readonly statuses: readonly ('pass' | 'fail')[];
};

export type CheckResult = {
  readonly check: SyntheticCheck;
  readonly passed: boolean;
};

export function checkResults(
  verdicts: readonly FeatureVerdict[]
): readonly CheckResult[] {
  return verdicts.map((verdict) => {
    const check = checkOfFeature(verdict.featureUri);
    if (check === null) {
      throw new Error(
        `observability: ${verdict.featureUri} is a live feature with no synthetic check name; add it to SYNTHETIC_CHECKS in libs/observability-server-ts/src/synthetic-checks.ts`
      );
    }
    return {
      check,
      passed:
        verdict.statuses.length > 0 &&
        verdict.statuses.every((status) => status === 'pass'),
    };
  });
}

export const SYNTHETIC_SERVICE_NAME = technicalName(['health']);

export function checkResultsRequest(input: {
  readonly results: readonly CheckResult[];
  readonly environment: string;
  readonly atMs: number;
  readonly version: string;
}): unknown {
  return otlpGaugeRequest({
    contract: SYNTHETIC_CHECK_METRIC,
    service: { name: SYNTHETIC_SERVICE_NAME, version: input.version },
    environment: input.environment,
    atMs: input.atMs,
    readings: input.results.map((result) => ({
      attributes: { [SYNTHETIC_CHECK_DIMENSION]: result.check },
      value: result.passed ? 1 : 0,
    })),
  });
}

export function metricsEndpoint(collectorUrl: string): string {
  const base = collectorUrl.trim().replace(/\/+$/, '');
  const root = base.replace(/\/v1\/(traces|logs|metrics)$/, '');
  return `${root}/v1/metrics`;
}
