import { createSlot } from './process-state';

type RealStackBooter = () => Promise<void>;

const booter = createSlot<RealStackBooter>();

export function registerRealStackBooter(boot: RealStackBooter): void {
  booter.set(boot);
}

export async function ensureRealStack(): Promise<void> {
  const boot = booter.get();
  if (boot === null) {
    throw new Error(
      'HARNESS_MODE=real: no real-stack booter registered — run through `bun run --filter @apps/product-ts test:max`, which preloads it'
    );
  }
  await boot();
}
