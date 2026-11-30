import type {
  GameSession,
  GameSessionSide,
} from '@libs/game-session-shared-ts/game-session-state';
import { type Accessor, createMemo } from 'solid-js';

export type FrameViewerRole = 'host' | 'seated' | 'member' | 'watcher';

export type FrameViewerFacts = {
  readonly configures: boolean;
  readonly joins: boolean;
  readonly seated: boolean;
  readonly openSeats: number;
};

export function frameViewerRole(facts: FrameViewerFacts): FrameViewerRole {
  if (facts.configures) return 'host';
  if (facts.seated) return 'seated';
  if (facts.joins && facts.openSeats > 0) return 'member';
  return 'watcher';
}

export function frameOpenSides(game: GameSession | null): GameSessionSide[] {
  return game === null
    ? []
    : game.sides.filter((side) => game[side].kind === 'open');
}

export type FrameViewerModel = {
  readonly current: Accessor<GameSession | null>;
  readonly mySide: Accessor<GameSessionSide | null>;
  readonly canConfigure: Accessor<boolean>;
  readonly canJoin: Accessor<boolean>;
};

export function useFrameViewer(model: FrameViewerModel): {
  readonly role: Accessor<FrameViewerRole>;
  readonly openSides: Accessor<GameSessionSide[]>;
} {
  const openSides = createMemo(() => frameOpenSides(model.current()));
  const role = createMemo(() =>
    frameViewerRole({
      configures: model.canConfigure(),
      joins: model.canJoin(),
      seated: model.mySide() !== null,
      openSeats: openSides().length,
    })
  );
  return { role, openSides };
}
