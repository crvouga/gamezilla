import type { ProductHarness } from '@libs/harness-ts/harness';

function isProductHarness(value: object): value is ProductHarness {
  return 'session' in value && 'harness' in value;
}

/**
 * A partial world standing in for the full product harness. Only the parts a
 * test drives are supplied; the two sections every world has are checked at
 * runtime so a double missing one fails loudly instead of being trusted.
 */
export function productHarnessDouble(partial: object): ProductHarness {
  if (!isProductHarness(partial))
    throw new Error('product harness double needs a session and a harness');
  return partial;
}
