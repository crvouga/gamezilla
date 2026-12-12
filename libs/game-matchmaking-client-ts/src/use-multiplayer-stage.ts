import { awaitingSetups } from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerSides } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import {
  DEFAULT_TIME_CONTROL,
  timeControlOf,
} from '@libs/game-matchmaking-shared-ts/time-control';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState, useKvOptional } from '@pkgs/kv-root-client-ts/solid';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { jsonKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import type { MultiplayerFindChoice } from './matchmaking-home-view';
import type { MultiplayerConfirm } from './multiplayer-game-view';
import type { MultiplayerControlsModel } from './use-multiplayer-controls';
import type { MultiplayerData } from './use-multiplayer-data';

export type MultiplayerStage =
  | 'loading'
  | 'unavailable'
  | 'denied'
  | 'idle'
  | 'searching'
  | 'setup'
  | 'playing'
  | 'finished';

export type MultiplayerStanding = {
  readonly denied: boolean;
  readonly loading: boolean;
  readonly game: {
    readonly ongoing: boolean;
    readonly awaitingSetups: boolean;
  } | null;
  readonly searching: boolean;
  readonly mayFind: boolean;
};

export function multiplayerStageOf(
  standing: MultiplayerStanding
): MultiplayerStage {
  if (standing.denied) return 'denied';
  if (standing.game?.ongoing === true)
    return standing.game.awaitingSetups ? 'setup' : 'playing';
  if (standing.searching) return 'searching';
  if (standing.game !== null) return 'finished';
  if (standing.loading) return 'loading';
  return standing.mayFind ? 'idle' : 'unavailable';
}

export function multiplayerPlaying(stage: MultiplayerStage): boolean {
  return (
    stage === 'searching' ||
    stage === 'setup' ||
    stage === 'playing' ||
    stage === 'finished'
  );
}

export function useMultiplayerStage(
  data: MultiplayerData,
  denied: Accessor<boolean>,
  pending: Accessor<boolean>
): Accessor<MultiplayerStage> {
  const rules = useTurnGames();
  return createMemo(() => {
    if (pending()) return 'loading';
    const game = data.game();
    return multiplayerStageOf({
      denied: denied(),
      loading: data.loading(),
      game:
        game === null
          ? null
          : {
              ongoing: game.outcome === 'ongoing',
              awaitingSetups:
                rules.forPosition(game.fen).setup !== undefined &&
                awaitingSetups(game),
            },
      searching: data.search()?.standing === 'waiting',
      mayFind: data.participant() || data.hostId() === data.myId(),
    });
  });
}

const TIME_CONTROLS_KEY = asKeyword('chess.multiplayer/chosen-time-control');

function isTimeControlMap(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === 'string')
  );
}

const TIME_CONTROLS_CODEC = jsonKvCodec<Record<string, string>>(
  TIME_CONTROLS_KEY,
  isTimeControlMap
);

function validPlainClock(id: string | null | undefined): string | null {
  if (!id || timeControlOf(id) === null) return null;
  return id.split('/').at(-1) ?? null;
}

const rememberedTimeControls = new WeakMap<Kv, Record<string, string>>();

export function useMultiplayerFind(data: MultiplayerData) {
  const rules = useTurnGames();
  const kv = useKvOptional();
  const [saved, setSaved] = createKvState<Record<string, string>>({
    key: TIME_CONTROLS_KEY,
    default: kv === undefined ? {} : (rememberedTimeControls.get(kv) ?? {}),
    codec: TIME_CONTROLS_CODEC,
  });
  createEffect(saved, (current) => {
    if (kv !== undefined) rememberedTimeControls.set(kv, current);
  });
  const timeControl = (): string =>
    validPlainClock(saved()[data.gameId()]) ??
    validPlainClock(data.current()?.time_control) ??
    DEFAULT_TIME_CONTROL;
  const choose = (next: string): void => {
    const plain = validPlainClock(next);
    if (plain === null) return;
    setSaved((prev) => {
      const updated = { ...prev, [data.gameId()]: plain };
      if (kv !== undefined) rememberedTimeControls.set(kv, updated);
      return updated;
    });
  };
  const find = createMemo(
    (): MultiplayerFindChoice => ({
      players: gameSides(rules.byId(data.gameId())).length,
      timed:
        rules.capability(data.gameId(), 'matchmaking')?.clockChoices === true,
      timeControl: timeControl(),
      fresh: data.current() === null && data.search() === null,
    })
  );
  return { find, choose };
}

export function useMultiplayerConfirm(
  data: MultiplayerData,
  controls: MultiplayerControlsModel
) {
  const [confirming, setConfirming] = createSignal<MultiplayerConfirm | null>(
    null
  );
  const [leaving, setLeaving] = createSignal(false);
  return {
    confirming,
    leaving,
    open: (kind: MultiplayerConfirm, fromBack = false): void => {
      setLeaving(fromBack);
      setConfirming(kind);
    },
    close: (): void => {
      setConfirming(null);
    },
    manyPlayers: (): boolean => {
      const game = data.game();
      return game !== null && multiplayerSides(game).length > 2;
    },
    run: () =>
      confirming() === 'abort' ? controls.abort() : controls.resign(),
  };
}
