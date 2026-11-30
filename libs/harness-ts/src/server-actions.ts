import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { ProductHarness } from './harness';
import { caps, clientIds, serverIds } from './observations';

export const spawnServerNode = defineAction({
  name: 'spawnServerNode',
  act: async (s: ProductHarness) => {
    await s.harness.spawnServer();
  },
});

export const dropServerNode = defineAction({
  name: 'dropServerNode',
  enabled: (s: ProductHarness) => serverIds(s).length > 1,
  act: async (s: ProductHarness, id: string) => {
    if (id === '' || s.harness.serverIds().length <= 1) return;
    await s.harness.dropServer(id);
  },
});

export const partitionLoadBalancer = defineAction({
  name: 'partitionLoadBalancer',
  enabled: (s: ProductHarness) =>
    caps(s).includes('partition') && clientIds(s).length > 0,
  act: (s: ProductHarness, id: string) => {
    if (id === '') return;
    s.session.network.partition(s.harness.loadBalancer.id, id);
  },
});

export const productServerActions = [
  spawnServerNode,
  dropServerNode,
  partitionLoadBalancer,
] as const;
