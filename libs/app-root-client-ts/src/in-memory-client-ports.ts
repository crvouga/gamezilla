import type {
  AnimationFramePort,
  ClientEnv,
} from '@libs/app-env-client-ts/client-env';
import type { DevMenuItem, DevMenuPort } from '@libs/app-root-shared-ts/ports';
import {
  createAlwaysOwnerSyncLease,
  createInMemorySyncLeasePort,
} from '@libs/app-root-shared-ts/sync-lease-port';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { createRecordingClipboard } from '@pkgs/device-shared-ts/clipboard';
import { createRecordingHaptics } from '@pkgs/device-shared-ts/haptics';
import { createMotionPreference } from '@pkgs/device-shared-ts/motion-preference';
import { createInMemoryNetworkStatePort } from '@pkgs/device-shared-ts/network-state';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import { alwaysOnLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { createSessionIdentityPort } from '@pkgs/uuid-shared-ts/session-identity';

const DEFAULT_FRAME_MS = 16;

export type InMemoryClientPorts = Pick<
  ClientEnv,
  | 'network'
  | 'lifecycle'
  | 'clipboard'
  | 'haptics'
  | 'audio'
  | 'motion'
  | 'devMenu'
  | 'objectStore'
  | 'syncLease'
  | 'sessionIdentity'
  | 'frame'
  | 'origin'
  | 'hardReload'
>;

export function createTimerAnimationFramePort(
  clock: Pick<Clock, 'now'>,
  timers: Pick<Timers, 'setTimeout' | 'clearTimeout'>
): AnimationFramePort {
  let nextHandle = 1;
  const cancels = new Map<number, () => void>();
  return {
    request(callback) {
      const id = nextHandle++;
      const timer = timers.setTimeout(() => {
        cancels.delete(id);
        callback(clock.now());
      }, DEFAULT_FRAME_MS);
      cancels.set(id, () => timers.clearTimeout(timer));
      return id;
    },
    cancel(handle) {
      const stop = cancels.get(handle);
      if (stop === undefined) return;
      cancels.delete(handle);
      stop();
    },
  };
}

function createNoopAnimationFramePort(): AnimationFramePort {
  let nextHandle = 1;
  return {
    request: () => nextHandle++,
    cancel: () => undefined,
  };
}

function createInMemoryDevMenuPort(): DevMenuPort {
  const items: DevMenuItem[] = [];
  return {
    registerItems: (registered) => {
      items.splice(0, items.length, ...registered);
      return Promise.resolve();
    },
  };
}

export function createInMemoryClientPorts(options?: {
  readonly clock?: Pick<Clock, 'now'>;
  readonly timers?: Pick<Timers, 'setTimeout' | 'clearTimeout'>;
  readonly origin?: string;
}): InMemoryClientPorts {
  const originValue = options?.origin ?? 'http://localhost';
  const identities = new Map<string, string>();
  const claims = createInMemorySyncLeasePort();
  return {
    motion: createMotionPreference(),
    network: createInMemoryNetworkStatePort(),
    lifecycle: alwaysOnLifecycle(),
    clipboard: createRecordingClipboard(),
    haptics: createRecordingHaptics(),
    audio: createInMemoryAudioPlaybackPort(),
    devMenu: createInMemoryDevMenuPort(),
    objectStore: new ObjectStoreImplInMemory(),
    syncLease: createAlwaysOwnerSyncLease(),
    sessionIdentity: createSessionIdentityPort({
      storage: {
        read: (key) => Promise.resolve(identities.get(key) ?? null),
        write: (key, value) => {
          if (value === null) identities.delete(key);
          else identities.set(key, value);
          return Promise.resolve();
        },
      },
      claim: claims.acquire,
    }),
    frame:
      options?.clock !== undefined && options.timers !== undefined
        ? createTimerAnimationFramePort(options.clock, options.timers)
        : createNoopAnimationFramePort(),
    origin: () => originValue,
    hardReload: () => undefined,
  };
}
