import type { Rng } from './rng';

export type Gen<T> = (rng: Rng) => T;
