import {
  recordFeedbackTrace,
  registerFeedbackContext,
} from '@pkgs/feedback-shared-ts/context';
import type { ObservabilityIdentity } from '@pkgs/observability-root-shared-ts/identity';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';

type BrowserIdentityState = {
  identity: ObservabilityIdentity;
  recentTraceId: string | undefined;
};

const identityState: BrowserIdentityState = {
  identity: {},
  recentTraceId: undefined,
};

export const BROWSER_STARTUP_STAGES = [
  'client.boot.pool',
  'client.boot.registry',
  'client.boot.app',
  'client.boot.lease',
  'db.connect',
  'db.migrate',
  'client.boot.config',
  'client.sync.connect',
] as const;
export type BrowserStartupStage = (typeof BROWSER_STARTUP_STAGES)[number];

const pendingStartup = new Map<BrowserStartupStage, number>();

export async function trackBrowserStartup<T>(
  stage: BrowserStartupStage,
  work: () => Promise<T>
): Promise<T> {
  pendingStartup.set(stage, (pendingStartup.get(stage) ?? 0) + 1);
  try {
    return await work();
  } finally {
    const remaining = (pendingStartup.get(stage) ?? 1) - 1;
    if (remaining === 0) pendingStartup.delete(stage);
    else pendingStartup.set(stage, remaining);
  }
}

export function pendingBrowserStartup(): readonly BrowserStartupStage[] {
  return [...pendingStartup.keys()];
}

export function setBrowserSessionId(sessionId: string): void {
  identityState.identity = { ...identityState.identity, sessionId };
}

export function setBrowserLocalIdentity(
  userId: string | null,
  deviceId: string | null
): void {
  const { identity } = identityState;
  identityState.identity = {
    ...(identity.sessionId === undefined
      ? {}
      : { sessionId: identity.sessionId }),
    ...(identity.buildSha === undefined ? {} : { buildSha: identity.buildSha }),
    ...(userId === null ? {} : { userId }),
    ...(deviceId === null ? {} : { deviceId }),
  };
}

function deviceTimeZone(): string | undefined {
  const zone = dateTimeFormat(undefined).resolvedOptions().timeZone;
  return typeof zone === 'string' && zone.length > 0 ? zone : undefined;
}

export function browserObservabilityIdentity(): ObservabilityIdentity {
  const zone = deviceTimeZone();
  const { identity } = identityState;
  return zone === undefined ? identity : { ...identity, deviceTimeZone: zone };
}

export function recordRecentTraceId(traceId: string): void {
  identityState.recentTraceId = traceId;
  recordFeedbackTrace(traceId);
}

export function installBrowserObsHelper(): void {
  registerFeedbackContext({
    name: 'session',
    collect: () => ({
      ...browserObservabilityIdentity(),
      startupPending: pendingBrowserStartup(),
    }),
  });
  Object.assign(window, { __obs: obsSummary });
}

function obsSummary(): string {
  const { identity, recentTraceId } = identityState;
  const traceId = recentTraceId ?? 'unavailable';
  const sessionId = identity.sessionId ?? 'unavailable';
  return [
    `user.id=${identity.userId ?? 'unavailable'}`,
    `session.id=${sessionId}`,
    `app.device.id=${identity.deviceId ?? 'unavailable'}`,
    `trace.id=${traceId}`,
    `startup.pending=${pendingBrowserStartup().join(',')}`,
    `obs find ${sessionId} --source prod`,
  ].join('\n');
}
