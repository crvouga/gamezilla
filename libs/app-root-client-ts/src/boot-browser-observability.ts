import {
  installBrowserObsHelper,
  setBrowserSessionId,
} from '@libs/app-env-client-ts/browser-identity';
import {
  getCommitHash,
  hasCommitProvenance,
} from '@libs/app-root-shared-ts/app-metadata';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { rememberAppUsable } from '@pkgs/observability-root-client-ts/experience-launch';
import { setMutationCorrelationIdentity } from '@pkgs/sync-engine-shared-ts/interaction-correlation';
import type { BrowserObservabilityArgs } from './browser-observability-args';

const telemetry = deferredModule(() => import('./start-browser-observability'));

let booted = false;

export function bootBrowserObservability(args: BrowserObservabilityArgs): void {
  if (booted) return;
  booted = true;
  const buildSha = hasCommitProvenance() ? getCommitHash() : 'development';
  const sessionId = args.env.createId();
  setBrowserSessionId(sessionId);
  setMutationCorrelationIdentity(sessionId, buildSha);
  installBrowserObsHelper();
  rememberAppUsable(args.monotonicNow);
  args.startWhen(() => {
    void telemetry
      .load()
      .then((loaded) => loaded.startBrowserObservability(args, buildSha));
  });
}
