// @io-wall-ok environment
import type { IAsyncProperty, IProperty, Parameters } from 'fast-check';
import fc from 'fast-check';

export type AssertPropertyParams = Parameters<unknown>;

export function propertyNumRuns(): number {
  const fromEnv = process.env['PBT_NUM_RUNS'];
  const numRuns =
    fromEnv !== undefined && fromEnv.length > 0 ? Number(fromEnv) : 40;
  return Number.isFinite(numRuns) && numRuns > 0 ? numRuns : 10;
}

function seedFor(params: AssertPropertyParams | undefined): number | undefined {
  const raw = process.env['FC_SEED'];
  if (raw !== undefined && raw.length > 0) {
    const seed = Number(raw);
    if (Number.isFinite(seed)) return seed;
  }
  return (
    params?.seed ?? (process.env['PBT_RANDOM'] === '1' ? undefined : 424_242)
  );
}

function runsFor(params: AssertPropertyParams | undefined): number {
  const budget = propertyNumRuns();
  const requested = process.env['PBT_NUM_RUNS'];
  if (requested !== undefined && requested.length > 0) {
    return Math.max(params?.numRuns ?? 0, budget);
  }
  return params?.numRuns ?? budget;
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
  const seed = seedFor(params);
  return fc.assert(property, {
    verbose: 2,
    ...params,
    numRuns: runsFor(params),
    ...(seed === undefined ? {} : { seed }),
  });
}
