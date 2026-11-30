import fc from 'fast-check';

import type { HarnessSessionQuery } from './harness-domain-pack';

export type SyncArgs = {
  readonly rowImageFanout: boolean;
  readonly liveResendOnReconnect: boolean;
  readonly bufferOutboundLive: boolean;
  readonly clientCount: number;
  readonly sessionQuery?: HarnessSessionQuery;
};

export const arbSeed = (): fc.Arbitrary<number> =>
  fc.integer({ min: 1, max: 1_000_000 });

export function arbSyncArgs(): fc.Arbitrary<SyncArgs> {
  return fc.record({
    rowImageFanout: fc.boolean(),
    liveResendOnReconnect: fc.boolean(),
    bufferOutboundLive: fc.boolean(),
    clientCount: fc.integer({ min: 2, max: 3 }),
  });
}
