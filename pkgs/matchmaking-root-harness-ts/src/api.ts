import type {
  Matchmaking,
  TickOptions,
  TickResult,
} from '@pkgs/matchmaking-root-shared-ts/matchmaking';
import type {
  DistanceFormula,
  JoinInput,
  LeaveResult,
  StatusResult,
  UpdateFormulasResult,
} from '@pkgs/matchmaking-root-shared-ts/types';
export type HarnessJoinInput = Omit<JoinInput, 'ownerId' | 'requestId'> & {
  readonly ownerId?: string;
  readonly requestId?: string;
};

export type MatchmakingHarnessBackend = 'sqlite' | 'postgres' | 'postgres-live';

export type HarnessParticipant = {
  readonly participantId: string;
  readonly ownerId: string;
  readonly joinedOn: string;
  readonly status: (replicaId?: string) => Promise<StatusResult | null>;
  readonly leave: (replicaId?: string) => Promise<LeaveResult>;
  readonly updateFormulas: (
    formulas: readonly DistanceFormula[],
    replicaId?: string
  ) => Promise<UpdateFormulasResult>;
};

export type HarnessReplica = {
  readonly id: string;
  readonly mm: Matchmaking;
  readonly join: (input: HarnessJoinInput) => Promise<HarnessParticipant>;
  readonly tick: (opts?: TickOptions) => Promise<TickResult>;
};

export type MatchmakingHarnessRuntime = {
  readonly replicas: ReadonlyMap<string, HarnessReplica>;
  readonly replica: (id: string) => HarnessReplica;
  readonly addReplica: (id: string) => Promise<HarnessReplica>;
  readonly mm: Matchmaking;
  readonly join: (
    input: HarnessJoinInput,
    replicaId?: string
  ) => Promise<HarnessParticipant>;
  readonly tick: (
    opts?: TickOptions,
    replicaId?: string
  ) => Promise<TickResult>;
  readonly tickAll: (opts?: TickOptions) => Promise<readonly TickResult[]>;
};
