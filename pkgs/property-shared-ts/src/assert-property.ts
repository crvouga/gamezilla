// @io-wall-ok environment
import type { IAsyncProperty, IProperty, Parameters } from 'fast-check';
import fc from 'fast-check';

export type AssertPropertyParams = Parameters<unknown>;

let configured = false;

export function propertyNumRuns(): number {
  const fromEnv = process.env['PBT_NUM_RUNS'];
  const numRuns =
    fromEnv !== undefined && fromEnv.length > 0 ? Number(fromEnv) : 40;
  return Number.isFinite(numRuns) && numRuns > 0 ? numRuns : 10;
}

function configureFastCheck(): void {
  if (configured) return;
  configured = true;

  const random = process.env['PBT_RANDOM'] === '1';
  const seedRaw = process.env['FC_SEED'];
  const seed = random
    ? undefined
    : seedRaw !== undefined && seedRaw.length > 0
      ? Number(seedRaw)
      : 424_242;

  fc.configureGlobal({
    numRuns: propertyNumRuns(),
    ...(seed !== undefined && Number.isFinite(seed) ? { seed } : {}),
    verbose: 2,
  });
}

export function assertProperty<Ts>(
  _name: string,
  property: IProperty<Ts>,
  params?: AssertPropertyParams
): void;
export function assertProperty<Ts>(
  _name: string,
  property: IAsyncProperty<Ts>,
  params?: AssertPropertyParams
): Promise<void>;
export function assertProperty<Ts>(
  _name: string,
  property: IProperty<Ts> | IAsyncProperty<Ts>,
  params?: AssertPropertyParams
): void | Promise<void> {
  configureFastCheck();
  return fc.assert(property, params);
}
