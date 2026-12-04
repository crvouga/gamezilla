// @io-wall-ok clock timers random

import { present } from '@pkgs/assert-root-shared-ts/present';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import type { RoomServerEnv } from './room-server-env';

function unpredictableRandom(): number {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  return (
    ((present(high, 'high') >>> 5) * 67108864 + (present(low, 'low') >>> 6)) /
    9007199254740992
  );
}

function mintWallSeed(): bigint {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let n = 0n;
  for (const b of bytes) {
    n = (n << 8n) | BigInt(b);
  }
  return n === 0n ? 1n : n;
}

export function wallRoomServerEnv(): RoomServerEnv {
  return {
    clock: wallClock,
    timers: wallTimers,
    createId: () => crypto.randomUUID(),
    random: unpredictableRandom,
    seed: mintWallSeed(),
  };
}
