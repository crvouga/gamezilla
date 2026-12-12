import type {
  GameSession,
  GameSessionParticipant,
  GameSessionSide,
} from '@libs/game-session-shared-ts/game-session-state';
import { GAME_SESSION_SIDES } from '@libs/game-session-shared-ts/game-session-state';
import { t } from '@lingui/core/macro';
import type { GamePlayerState } from '@pkgs/game-ui-client-ts/game-player-parts';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import { useGameSideLabel } from '@pkgs/turn-game-client-ts/use-game-side-label';
import type { GameSeatStat } from '@pkgs/turn-game-shared-ts/game-frame';
import type { BotDifficulty } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createMemo } from 'solid-js';
import { frameSwatch } from './game-frame-look';
import type { FrameBoard } from './game-frame-play';
import { useFramePlayerPress } from './game-frame-player-press';
import { frameTable, sameTable } from './game-frame-table';
import type {
  FrameHolder,
  FrameInvitee,
  FramePlaySeat,
  FrameSeat,
  FrameSeatChoices,
  FrameSetupSeat,
  FrameTable,
} from './game-frame-view-types';
import { useBotLevel } from './game-session-person';
import { sideRecord } from './game-session-side-record';
import {
  frameViewerHeld,
  usePersonName,
  useSeatNames,
  useSideClocks,
} from './game-session-status';
import type { GameSessionScreenModel } from './use-game-session-screen';

export function holderOf(
  participant: GameSessionParticipant,
  level: BotDifficulty | undefined
): FrameHolder {
  switch (participant.kind) {
    case 'person':
    case 'invitation':
      return { kind: participant.kind, person: participant.person };
    case 'bot':
      return { kind: 'bot', level };
    default:
      return { kind: participant.kind };
  }
}

export function frameSeatDeciding(
  game: GameSession,
  side: GameSessionSide,
  model: Pick<
    GameSessionScreenModel,
    'mySide' | 'submitting' | 'connected' | 'waiting' | 'canSubmit'
  >
): boolean {
  if (game.status !== 'active') return false;
  if (model.mySide() === side && frameViewerHeld(model)) return false;

  return game.awaiting.length > 0
    ? game.awaiting.includes(side)
    : game.turn === side;
}

function useFrameSeat(model: GameSessionScreenModel) {
  const presentation = useGamePresentation();
  const gameSideLabel = useGameSideLabel();
  const names = useSeatNames(model);
  const clocks = useSideClocks(model);
  const levels = sideRecord((side) => useBotLevel({ model, side }));
  return (game: GameSession, side: GameSessionSide): FrameSeat => ({
    side,
    sideLabel: gameSideLabel(game.fen, side),
    holder: holderOf(game[side], levels[side]()),
    plainName: names[side](),
    swatch: frameSwatch(presentation(game.fen).frame.seats.look(side)),
    clock: clocks[side](),
  });
}

function seatState(
  model: GameSessionScreenModel,
  out: boolean,
  participant: GameSessionParticipant
): GamePlayerState | null {
  if (out) return { kind: 'out', label: t`Out` };
  return participant.kind === 'person' &&
    model.awaySince(participant.person) !== null
    ? { kind: 'reconnecting', label: t`Away` }
    : null;
}

type SeatReading = {
  readonly stat: GameSeatStat | null;
  readonly out: boolean;
  readonly facts: readonly string[];
};
type SeatReadings = Readonly<Partial<Record<GameSessionSide, SeatReading>>>;

const NO_READINGS: SeatReadings = {};

function sameReading(a: SeatReading, b: SeatReading): boolean {
  return (
    a.out === b.out &&
    a.stat?.label === b.stat?.label &&
    a.stat?.value === b.stat?.value &&
    a.facts.length === b.facts.length &&
    a.facts.every((fact, index) => fact === b.facts[index])
  );
}

function sameReadings(a: SeatReadings, b: SeatReadings): boolean {
  return GAME_SESSION_SIDES.every((side) => {
    const one = a[side];
    const other = b[side];
    return one === undefined || other === undefined
      ? one === other
      : sameReading(one, other);
  });
}

function useSeatReadings(
  model: GameSessionScreenModel,
  board: FrameBoard
): Accessor<SeatReadings> {
  const presentation = useGamePresentation();
  return createMemo(
    (): SeatReadings => {
      const game = model.current();
      if (game === null) return NO_READINGS;
      const position = board.position();
      const seats = presentation(game.fen).frame.seats;
      return Object.fromEntries(
        game.sides.map((side) => [
          side,
          {
            stat: seats.stat(position, side),
            out: seats.out(position, side),
            facts: seats.facts(position, side, game.committed),
          },
        ])
      );
    },
    { equals: sameReadings }
  );
}

export function useFrameTable(
  model: GameSessionScreenModel,
  board: FrameBoard
): Accessor<FrameTable> {
  const presentation = useGamePresentation();
  const seat = useFrameSeat(model);
  const press = useFramePlayerPress(model.myId);
  const readings = useSeatReadings(model, board);
  const layout = createMemo(
    () => frameTable(model.current()?.sides ?? [], model.mySide()),
    { equals: sameTable }
  );
  const playSeat = (
    game: GameSession,
    side: GameSessionSide
  ): FramePlaySeat => {
    const reading = readings()[side];
    const participant = game[side];
    return {
      ...seat(game, side),
      stat: reading?.stat ?? null,
      state: seatState(model, reading?.out === true, participant),
      standIn: game.standIns.includes(side),
      committed: game.committed.includes(side),
      choosing: game.awaiting.includes(side),
      facts: reading?.facts ?? [],
      deciding: frameSeatDeciding(game, side, model),
      reclaim:
        game.status === 'active' &&
        game.standIns.includes(side) &&
        participant.person === model.myId() &&
        model.canPlay(),
      onPress:
        participant.kind === 'person' &&
        participant.person === model.myId() &&
        side === model.mySide()
          ? board.session()?.onOwnSeatPress
          : participant.kind === 'person'
            ? press(participant.person)
            : undefined,
    };
  };
  return createMemo((): FrameTable => {
    const game = model.current();
    const table = layout();
    if (game === null) return { shape: 'none', near: null, others: [] };
    return {
      shape:
        presentation(game.fen).frame.boardSeats === true &&
        table.shape !== 'none'
          ? 'board'
          : table.shape,
      compactInset: presentation(game.fen).frame.compactInset,
      near: table.near === null ? null : playSeat(game, table.near),
      others: table.others.map((side) => playSeat(game, side)),
    };
  });
}

function useSeatChoices(model: GameSessionScreenModel) {
  const rules = useTurnGames();
  return (
    game: GameSession,
    side: GameSessionSide
  ): FrameSeatChoices | null => {
    if (!model.canConfigure()) return null;
    const id = rules.forPosition(game.fen).id;
    const bot = model.canBot() && game[side].kind === 'bot';
    return {
      localPlayers: rules.capability(id, 'vs-human')?.localPlayers === true,
      bots: model.canBot(),
      difficulties: bot
        ? (rules.capability(id, 'vs-bot')?.bots.difficulties ?? [])
        : [],
      difficulty: game.difficulty[side],
      invitees: model.canInvite()
        ? model.members().map((person) => ({
            person,
            plainName: '',
            disabled: game.sides.some((other) => game[other].person === person),
          }))
        : null,
    };
  };
}

export function useFrameOpponents(
  model: GameSessionScreenModel
): Accessor<readonly FrameInvitee[] | null> {
  return createMemo(() => {
    if (!model.canCreate() || !model.canInvite()) return null;
    const me = model.myId();
    return model
      .members()
      .filter((person) => person !== me)
      .map((person) => ({ person, plainName: '', disabled: false }));
  });
}

export function useFrameSetupSeats(
  model: GameSessionScreenModel
): Accessor<readonly FrameSetupSeat[]> {
  const seat = useFrameSeat(model);
  const choices = useSeatChoices(model);
  const inviterName = usePersonName(() => model.current()?.creator ?? '');
  const setupSeat = (
    game: GameSession,
    side: GameSessionSide
  ): FrameSetupSeat => {
    const holder = game[side];
    const mine = holder.person === model.myId();
    return {
      ...seat(game, side),
      host: holder.kind === 'person' && holder.person === game.creator,
      visiting: model.mySide() === side && !model.canConfigure(),
      own: model.mySide() === side,
      ready:
        holder.kind === 'bot' ||
        holder.kind === 'local' ||
        game.ready.includes(side),
      invitation:
        holder.kind === 'invitation'
          ? {
              mine,
              inviter: game.creator,
              inviterName: inviterName(),
              canAnswer: mine && model.canJoin(),
              canRevoke: model.canInvite(),
            }
          : null,
      canSit: holder.kind === 'open' && model.canJoin(),
      canLeave: holder.kind === 'person' && mine && model.canJoin(),
      choices: choices(game, side),
    };
  };
  return createMemo(() => {
    const game = model.current();
    return game === null ? [] : game.sides.map((side) => setupSeat(game, side));
  });
}
