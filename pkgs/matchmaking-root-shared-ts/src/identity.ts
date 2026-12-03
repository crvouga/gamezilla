import type { FormulaWire } from './formula-wire';
import type { StatusResult } from './types';

export type OwnerRequest = {
  readonly ownerId: string;
  readonly requestId: string;
};

export type SearchRequest = OwnerRequest & {
  readonly participantId: string;
};

export function searchIdFor(ownerId: string, requestId: string): string {
  return JSON.stringify([ownerId, requestId]);
}

export type CurrentSearch = {
  readonly participantId: string;
  readonly joinedAtMs: number;
  readonly observedAtMs: number;
  readonly formulas: readonly FormulaWire[];
  readonly result: StatusResult | null;
};
