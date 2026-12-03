import type {
  AttributeState,
  AttributeTag,
} from '@pkgs/attribute-shared-ts/attribute';
import type { OwnerRequest } from './identity';

export type ParticipantStatus = 'waiting' | 'matched';

export type MatchedParticipant = {
  readonly participantId: string;
  readonly joinedAt: Date;
  readonly data: AttributeState;
  readonly metadata?: Record<string, unknown> | null;
};

export type WaitingStatus = {
  readonly status: 'waiting';
  readonly data: AttributeState;
  readonly metadata?: Record<string, unknown> | null;
};

export type MatchedStatus = {
  readonly status: 'matched';
  readonly data: AttributeState;
  readonly matchId: string;
  readonly metadata?: Record<string, unknown> | null;
  readonly peers: readonly MatchedParticipant[];
};

export type StatusResult = WaitingStatus | MatchedStatus;

export type JoinInput = OwnerRequest & {
  readonly data: AttributeState;
  readonly formulas: readonly DistanceFormula[];
  readonly groupSize?: number;
  readonly metadata?: Record<string, unknown> | null;
};

export type UpdateFormulasResult = {
  readonly updated: boolean;
};

export type JoinResult = {
  readonly participantId: string | null;
  readonly outcome: 'started' | 'already_waiting' | 'unavailable';
};

export type LeaveResult = {
  readonly removed: boolean;
};

export type _MatchPassResult = {
  readonly matches: number;
};

export type DistanceFormulaNumericTerm = {
  readonly tag: AttributeTag<number>;
  readonly weight: number;
};

export type DistanceFormulaCategoricalTerm = {
  readonly tag: AttributeTag<unknown>;
  readonly penalty: number;
};

export type DistanceFormulaPartitionTerm = {
  readonly tag: AttributeTag<unknown>;
};

export type DistanceFormula = {
  readonly numeric: readonly DistanceFormulaNumericTerm[];
  readonly categorical?: readonly DistanceFormulaCategoricalTerm[];
  readonly partition?: readonly DistanceFormulaPartitionTerm[];
  readonly radius?: RadiusOptions;
};

export type RadiusOptions = {
  readonly baseRadius: number;
  readonly radiusGrowthPerSecond: number;
  readonly maxRadius: number;
};

export const DEFAULT_RADIUS_OPTIONS: RadiusOptions = {
  baseRadius: 50,
  radiusGrowthPerSecond: 10,
  maxRadius: 400,
};
