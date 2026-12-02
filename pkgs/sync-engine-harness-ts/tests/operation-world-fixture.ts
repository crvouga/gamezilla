import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { openOperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';

export function createWorldTracker() {
  const opened: OperationWorld[] = [];
  return {
    open: async (
      options: Parameters<typeof openOperationWorld>[0] = {}
    ): Promise<OperationWorld> => {
      const world = await openOperationWorld(options);
      opened.push(world);
      return world;
    },
    disposeAll: async (): Promise<void> => {
      for (const world of opened.splice(0)) await world.dispose();
    },
  };
}

export function present<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} is missing`);
  return value;
}
