import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { OfflineNetworkController } from './offline-network-controller';

export type BrowserObservabilityArgs = {
  readonly env: ClientEnv;
  readonly offline: OfflineNetworkController;
  readonly timeOriginMs: number;
  readonly monotonicNow: () => number;
  readonly startWhen: (start: () => void) => void;
};
