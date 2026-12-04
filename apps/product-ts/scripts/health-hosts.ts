import { relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { REPO_ROOT } from './health-paths';

export type Environment = {
  readonly production: boolean;
  readonly observability: boolean;
  readonly deployment: boolean;
};

export const ENVIRONMENT_NEEDS = [
  'production',
  'observability',
  'deployment',
] as const satisfies readonly (keyof Environment)[];

export type HostLimit = {
  readonly feature: string;
  readonly scenario?: string;
  readonly needs: keyof Environment;
  readonly why: string;
};

export const HOST_LIMITS: readonly HostLimit[] = [
  {
    feature: 'specs/journeys/critical-journeys.feature',
    needs: 'production',
    why: 'the critical journeys drive a real browser against the production web app',
  },
  {
    feature: 'specs/billing/payments.feature',
    scenario: 'People can pay for Plus in production',
    needs: 'production',
    why: 'only production takes real payments',
  },
  {
    feature: 'specs/runtime/request-records.feature',
    needs: 'observability',
    why: 'with OBSERVABILITY_ENABLED=0 the environment keeps no request records',
  },
  {
    feature: 'specs/runtime/serving-people.feature',
    scenario:
      'The app brings up what people saved without keeping them waiting',
    needs: 'observability',
    why: 'with OBSERVABILITY_ENABLED=0 the environment keeps no request records to measure',
  },
  {
    feature: 'specs/profile/finding-a-person.feature',
    needs: 'observability',
    why: 'with OBSERVABILITY_ENABLED=0 the environment keeps no trail of what happened to a person',
  },
  {
    feature: 'specs/auth/sign-in.feature',
    scenario: 'Google agrees to send people back after they sign in',
    needs: 'production',
    why: "only production's callback host (env-file hosts.auth) is registered with Google",
  },
  {
    feature: 'specs/auth/sign-in.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's sign-in settings from its secret store",
  },
  {
    feature: 'specs/billing/payments.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's billing mode from its secret store",
  },
  {
    feature: 'specs/runtime/declared-environment.feature',
    needs: 'deployment',
    why: "it compares the deployed environment's infrastructure with what the team declared",
  },
  {
    feature: 'specs/runtime/serving-people.feature',
    needs: 'deployment',
    why: "it checks the deployed environment's database and settings through its secret store",
  },
  {
    feature: 'specs/runtime/stored-files.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's bucket from its secret store",
  },
  {
    feature: 'specs/runtime/reaching-the-app.feature',
    needs: 'deployment',
    why: "it checks the deployed environment's addresses and certificates",
  },
  {
    feature: 'specs/runtime/connected-services.feature',
    needs: 'deployment',
    why: "it checks the deployed environment's credentials with each outside service",
  },
  {
    feature: 'specs/runtime/data-copies.feature',
    needs: 'deployment',
    why: "it asks PlanetScale for the deployed environment's database backups",
  },
  {
    feature: 'specs/spaces/spaces.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's Cloudflare account",
  },
  {
    feature: 'specs/spaces/live-updates.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's synced configuration from its database",
  },
];

export const BROWSER_FREE_FEATURES: readonly string[] = [
  'specs/auth/sign-in.feature',
  'specs/billing/payments.feature',
  'specs/feedback/receiving-bug-reports.feature',
  'specs/profile/finding-a-person.feature',
  'specs/runtime/connected-services.feature',
  'specs/runtime/data-copies.feature',
  'specs/runtime/declared-environment.feature',
  'specs/runtime/reaching-the-app.feature',
  'specs/runtime/request-records.feature',
  'specs/runtime/serving-people.feature',
  'specs/runtime/stored-files.feature',
  'specs/spaces/live-updates.feature',
  'specs/spaces/spaces.feature',
];

export type HealthLanes = {
  readonly browser: readonly string[];
  readonly browserFree: readonly string[];
};

export function healthLanes(features: readonly string[]): HealthLanes {
  const free = (path: string) =>
    BROWSER_FREE_FEATURES.includes(slashPath(relative(REPO_ROOT, path)));
  return {
    browser: features.filter((path) => !free(path)),
    browserFree: features.filter(free),
  };
}

export function hostSkips(
  env: Environment,
  featureUri: string
): { readonly wholeFeature: boolean; readonly scenarios: readonly string[] } {
  const limits = HOST_LIMITS.filter(
    (limit) => limit.feature === featureUri && !env[limit.needs]
  );
  return {
    wholeFeature: limits.some((limit) => limit.scenario === undefined),
    scenarios: limits.flatMap((limit) =>
      limit.scenario === undefined ? [] : [limit.scenario]
    ),
  };
}
