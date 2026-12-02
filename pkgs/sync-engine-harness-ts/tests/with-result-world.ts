import {
  openResultWorld,
  type ResultWorld,
} from '@pkgs/sync-engine-harness-ts/result-world';

export async function withResultWorld<T>(
  run: (world: ResultWorld) => Promise<T>,
  options?: Parameters<typeof openResultWorld>[0]
): Promise<T> {
  const world = await openResultWorld(options);
  try {
    return await run(world);
  } finally {
    await world.dispose();
  }
}
