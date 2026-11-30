import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { DevMenuItem, DevMenuPort } from '@libs/app-root-shared-ts/ports';
import { createRecordingClipboard } from '@pkgs/device-shared-ts/clipboard';
import { createRecordingHaptics } from '@pkgs/device-shared-ts/haptics';
import { createMotionPreference } from '@pkgs/device-shared-ts/motion-preference';
import { createInMemoryNetworkStatePort } from '@pkgs/device-shared-ts/network-state';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';

export type InMemoryClientPorts = Pick<
  ClientEnv,
  | 'network'
  | 'clipboard'
  | 'haptics'
  | 'audio'
  | 'motion'
  | 'devMenu'
  | 'objectStore'
>;

function createInMemoryDevMenuPort(): DevMenuPort {
  const items: DevMenuItem[] = [];
  return {
    registerItems: (registered) => {
      items.splice(0, items.length, ...registered);
      return Promise.resolve();
    },
  };
}

export function createInMemoryClientPorts(): InMemoryClientPorts {
  return {
    motion: createMotionPreference(),
    network: createInMemoryNetworkStatePort(),
    clipboard: createRecordingClipboard(),
    haptics: createRecordingHaptics(),
    audio: createInMemoryAudioPlaybackPort(),
    devMenu: createInMemoryDevMenuPort(),
    objectStore: new ObjectStoreImplInMemory(),
  };
}
