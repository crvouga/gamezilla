import type {
  PaddleCustomData,
  PaddlePrice,
  PaddleProduct,
} from '@pkgs/billing-paddle-shared-ts/wire';

export type JsonRecord = Record<string, unknown>;

type Money = PaddlePrice['unit_price'];
type BillingCycle = NonNullable<PaddlePrice['billing_cycle']>;
type PriceOverride = PaddlePrice['unit_price_overrides'][number];
type CatalogStatus = PaddleProduct['status'];

const INTERVALS: readonly string[] = ['day', 'week', 'month', 'year'];

export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStatus(value: unknown): value is CatalogStatus {
  return value === 'active' || value === 'archived';
}

function isInterval(value: unknown): value is BillingCycle['interval'] {
  return typeof value === 'string' && INTERVALS.includes(value);
}

function isMoney(value: unknown): value is Money {
  return (
    isJsonRecord(value) &&
    isString(value['amount']) &&
    isString(value['currency_code'])
  );
}

function isBillingCycle(value: unknown): value is BillingCycle {
  return (
    isJsonRecord(value) &&
    isInterval(value['interval']) &&
    typeof value['frequency'] === 'number'
  );
}

function isNullableBillingCycle(value: unknown): value is BillingCycle | null {
  return value === null || isBillingCycle(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isPriceOverride(value: unknown): value is PriceOverride {
  return (
    isJsonRecord(value) &&
    isStringList(value['country_codes']) &&
    isMoney(value['unit_price'])
  );
}

function isPriceOverrides(value: unknown): value is PriceOverride[] {
  return Array.isArray(value) && value.every(isPriceOverride);
}

export function isCustomData(value: unknown): value is PaddleCustomData {
  return value === null || isJsonRecord(value);
}

export function productFields(body: JsonRecord): Partial<PaddleProduct> {
  const name = body['name'];
  const description = body['description'];
  const taxCategory = body['tax_category'];
  const status = body['status'];
  const customData = body['custom_data'];
  return {
    ...(isString(name) ? { name } : {}),
    ...(isString(description) || description === null ? { description } : {}),
    ...(isString(taxCategory) ? { tax_category: taxCategory } : {}),
    ...(isStatus(status) ? { status } : {}),
    ...(isCustomData(customData) ? { custom_data: customData } : {}),
  };
}

function priceIdentityFields(body: JsonRecord): Partial<PaddlePrice> {
  const productId = body['product_id'];
  const description = body['description'];
  const name = body['name'];
  const status = body['status'];
  return {
    ...(isString(productId) ? { product_id: productId } : {}),
    ...(isString(description) ? { description } : {}),
    ...(isString(name) || name === null ? { name } : {}),
    ...(isStatus(status) ? { status } : {}),
  };
}

function priceTermFields(body: JsonRecord): Partial<PaddlePrice> {
  const billingCycle = body['billing_cycle'];
  const trialPeriod = body['trial_period'];
  const unitPrice = body['unit_price'];
  const overrides = body['unit_price_overrides'];
  const customData = body['custom_data'];
  return {
    ...(isNullableBillingCycle(billingCycle)
      ? { billing_cycle: billingCycle }
      : {}),
    ...(isNullableBillingCycle(trialPeriod)
      ? { trial_period: trialPeriod }
      : {}),
    ...(isMoney(unitPrice) ? { unit_price: unitPrice } : {}),
    ...(isPriceOverrides(overrides) ? { unit_price_overrides: overrides } : {}),
    ...(isCustomData(customData) ? { custom_data: customData } : {}),
  };
}

export function priceFields(body: JsonRecord): Partial<PaddlePrice> {
  return { ...priceIdentityFields(body), ...priceTermFields(body) };
}
