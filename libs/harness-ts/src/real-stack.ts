type RealStackBooter = () => Promise<void>;

let booter: RealStackBooter | null = null;

export function registerRealStackBooter(boot: RealStackBooter): void {
  booter = boot;
}

export async function ensureRealStack(): Promise<void> {
  if (booter === null) {
    throw new Error(
      'HARNESS_MODE=real: no real-stack booter registered — run through `bun run --filter @apps/product-ts test:max`, which preloads it'
    );
  }
  await booter();
}
