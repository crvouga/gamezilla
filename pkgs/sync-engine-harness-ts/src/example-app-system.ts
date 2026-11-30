import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import { gen } from '@pkgs/harness-root-shared-ts/fast-check';
import type { SyncArgs } from './args';
import { arbSyncArgs } from './args';
import { exampleApp } from './example-app-app';
import { FAULT_PROFILE_NAMES, FAULT_PROFILES } from './fault-profiles';
import { DST_FAULTS } from './faults';
import { toKernelFaults } from './network';
import { createSyncHarness, syncVirtual } from './scenario-boot';
import type { SyncHarness } from './scenario-system';
import { SYNC_POOL_ACTIONS } from './sync-actions';
import { SYNC_PROPERTY_DEFS } from './sync-properties';

export const EXAMPLE_DST_FAULTS_HOST = 'virtual-dst-faults';

export function faultProfileRuntime(name: string): string {
  return `virtual-profile-${name}`;
}

export const EXAMPLE_DEFAULT_ARGS: SyncArgs = {
  rowImageFanout: true,
  liveResendOnReconnect: false,
  bufferOutboundLive: false,
  clientCount: 2,
};

export const exampleSystem = defineSystem<SyncHarness, SyncArgs>({
  name: 'sync.example',
  args: EXAMPLE_DEFAULT_ARGS,
  sample: () => gen(arbSyncArgs()),
  create: (session, args) => createSyncHarness(session, exampleApp, args),
  properties: [...SYNC_PROPERTY_DEFS],
  actions: SYNC_POOL_ACTIONS,
  runtimes: [
    defineRuntime({
      default: true,
      name: 'virtual',
      create: () => syncVirtual(),
    }),
    defineRuntime({
      name: EXAMPLE_DST_FAULTS_HOST,
      create: () => syncVirtual(toKernelFaults(DST_FAULTS)),
    }),
    ...FAULT_PROFILE_NAMES.map((name) =>
      defineRuntime({
        name: faultProfileRuntime(name),
        create: () => syncVirtual(toKernelFaults(FAULT_PROFILES[name].wire)),
      })
    ),
  ],
});

export const EXAMPLE_LARGE_CATALOG_ARGS: Partial<SyncArgs> = {
  sessionQuery: { name: 'notesLargeAll', params: {} },
};
