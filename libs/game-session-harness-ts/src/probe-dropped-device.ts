import { pollUntil } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';

const RECONNECT_WAIT_MS = 5000;
const RECONNECT_POLL_MS = 100;

export async function awaitDeviceDroppedByProbe(
  s: ProductHarness,
  isBack: () => boolean | Promise<boolean>,
  description: string
): Promise<void> {
  await s.session.advanceTime(RECONNECT_POLL_MS);
  await pollUntil(
    s,
    async () => {
      await s.harness.drainServerFetch();
      return (await isBack()) ? true : null;
    },
    { maxMs: RECONNECT_WAIT_MS, stepMs: RECONNECT_POLL_MS, description }
  );
}
