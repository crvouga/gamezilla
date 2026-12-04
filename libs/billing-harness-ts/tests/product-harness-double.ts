import type { ProductHarness } from '@libs/harness-ts/harness';

function isProductHarness(value: object): value is ProductHarness {
  return 'session' in value && 'harness' in value;
}

export function productHarnessDouble(partial: object): ProductHarness {
  if (!isProductHarness(partial))
    throw new Error('product harness double needs a session and a harness');
  return partial;
}
