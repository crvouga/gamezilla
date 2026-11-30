import type { AttributeState } from '@pkgs/attribute-shared-ts/attribute';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { FormulaWire } from './formula-wire';
import type { CurrentSearch, OwnerRequest, SearchRequest } from './identity';
import type { MatchmakingSchema } from './schema';
import type {
  DistanceFormula,
  JoinInput,
  JoinResult,
  LeaveResult,
  RadiusOptions,
  StatusResult,
  UpdateFormulasResult,
} from './types';

export type MatchmakingTuning = {
  readonly now: () => number;
  readonly createId: () => string;
  readonly maxPairsPerPass?: number;
};

export type MatchmakingConfig = {
  readonly schema: MatchmakingSchema;
  readonly radius?: RadiusOptions;
  readonly tuning: MatchmakingTuning;
};

export type MatchmakingAppOptions = {
  readonly requireAuth: MiddlewareHandler;
  readonly ownerId: (context: Context) => string;
};

export type TickOptions = {
  readonly maxPartitions?: number;
  readonly maxPassesPerPartition?: number;
  readonly concurrency?: number;
  readonly signal?: AbortSignal;
};

export type TickResult = {
  readonly matches: number;
  readonly passes: number;
  readonly partitions: number;
};

export type JoinInputRaw = OwnerRequest & {
  readonly data: AttributeState;
  readonly formulas: readonly FormulaWire[];
  readonly groupSize?: number;
  readonly metadata?: Record<string, unknown> | null;
};

export type UpdateFormulasInputRaw = {
  readonly formulas: readonly FormulaWire[];
};

export type Matchmaking = {
  ready(): Promise<void>;
  join(input: JoinInput): Promise<JoinResult>;
  joinRaw(input: JoinInputRaw): Promise<JoinResult>;
  leave(input: SearchRequest): Promise<LeaveResult>;
  status(ownerId: string, participantId: string): Promise<StatusResult | null>;
  current(ownerId: string): Promise<CurrentSearch | null>;
  setAvailable(ownerId: string, available: boolean): Promise<void>;
  setRestriction(
    ownerA: string,
    ownerB: string,
    restricted: boolean
  ): Promise<void>;
  canPair(ownerA: string, ownerB: string): Promise<boolean>;
  updateFormulas(
    input: SearchRequest,
    formulas: readonly DistanceFormula[]
  ): Promise<UpdateFormulasResult>;
  updateFormulasRaw(
    request: SearchRequest,
    input: UpdateFormulasInputRaw
  ): Promise<UpdateFormulasResult>;
  app(opts: MatchmakingAppOptions): Hono;
  tick(opts?: TickOptions): Promise<TickResult>;
};
