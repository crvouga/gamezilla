import type { PlusMembershipOffer } from '@pkgs/billing-root-shared-ts/offer';

export function resolveOfferPriceKey(
  offer: PlusMembershipOffer,
  productId: string | null | undefined
): string | null {
  if (!productId) return null;
  for (const [key, spec] of Object.entries(offer.prices)) {
    if (spec.catalogPriceId === productId || spec.key === productId) {
      return key;
    }
  }
  return null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readString(
  record: Record<string, unknown>,
  key: string
): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function readNumber(
  record: Record<string, unknown>,
  key: string
): number | null {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
