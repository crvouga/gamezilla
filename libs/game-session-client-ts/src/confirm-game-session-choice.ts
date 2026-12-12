import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import {
  ChangeGameSession,
  ChangeLocalGameSession,
  gameSessionChangeAnswer,
} from '@libs/game-session-shared-ts/game-session-commands';
import { localGameSessionChoiceAllowed } from '@libs/game-session-shared-ts/game-session-local';
import { GameSessionNoticeAttr } from '@libs/game-session-shared-ts/game-session-router';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { gameSessionChoiceWaits } from '@libs/game-session-shared-ts/game-session-waiting-move';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type {
  RoomClient,
  RoomCommandResult,
} from '@pkgs/room-root-client-ts/room-client';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

type GameSessionRoom = RoomClient<
  RoomState,
  RoomCommandPayload,
  RoomEvent,
  string
>;

type ConfirmationArgs = {
  room: GameSessionRoom | undefined;
  timers: Timers;
  clock: Clock;
  mayRunLocally: (operation: GameSessionChoice['operation']) => boolean;
  pending: Set<() => void>;
  rules: TurnGames;
  actor: string;
  chooseLocal?: (choice: GameSessionChoice) => Promise<void> | null;
  onWaiting?: () => void;
  prepare?: (
    state: RoomState,
    payload: RoomCommandPayload
  ) => RoomCommandPayload;
};

function confirmLocalChoice(
  args: ConfirmationArgs,
  choice: GameSessionChoice
): Promise<string | null> | null {
  const room = args.room;
  if (
    room !== undefined &&
    args.mayRunLocally(choice.operation) &&
    localGameSessionChoiceAllowed(
      GameSessionsAttr.from(room.getSnapshot()).current,
      choice,
      args.rules
    )
  ) {
    const local = ChangeLocalGameSession({
      choice,
      at: Math.floor(args.clock.now()),
    });
    const simulated =
      choice.operation === 'create' ? null : args.chooseLocal?.(choice);
    if (simulated != null) return simulated.then(() => null);
    const id = room.dispatch(
      args.prepare?.(room.getSnapshot(), local) ?? local
    );
    if (id === null) return Promise.reject(new Error(lastErrorReason(room)));
    const notice = GameSessionNoticeAttr.from(room.getSnapshot());
    return room.flushIo().then(() => {
      if (notice.commandId === id && notice.reason !== '')
        throw new Error(notice.reason);
      return id;
    });
  }
  return null;
}

function lastErrorReason(room: GameSessionRoom): string {
  return String(
    RoomMetaAttr.lastError.from(room.getSnapshot())?.['reason'] ??
      'choice failed'
  );
}

function roomOnline(room: GameSessionRoom): boolean {
  return (
    RoomMetaAttr.isConnected.from(room.getSnapshot()) &&
    RoomMetaAttr.isSynced.from(room.getSnapshot())
  );
}

function waitsForConnection(
  room: GameSessionRoom,
  choice: GameSessionChoice,
  args: Pick<ConfirmationArgs, 'rules' | 'actor'>
): boolean {
  return gameSessionChoiceWaits(
    GameSessionsAttr.from(room.getSnapshot()).current,
    choice,
    args.rules,
    args.actor
  );
}

type TimerHandle = ReturnType<Timers['setTimeout']>;

type Settlement = {
  done: boolean;
  commandId: string | null;
  result: RoomCommandResult | null;
  deadline: TimerHandle | null;
  readonly unsubscribers: (() => void)[];
  readonly pending: Set<() => void>;
  readonly cancel: () => void;
  readonly resolve: (commandId: string | null) => void;
  readonly reject: (error: Error) => void;
};

const CONFIRMATION_DEADLINE_MS = 15_000;

function settleConfirmation(
  settlement: Settlement,
  timers: Timers,
  reason: string
): void {
  if (settlement.done) return;
  settlement.done = true;
  for (const unsubscribe of settlement.unsubscribers) unsubscribe();
  if (settlement.deadline !== null) timers.clearTimeout(settlement.deadline);
  settlement.pending.delete(settlement.cancel);
  if (reason === '') settlement.resolve(settlement.commandId);
  else settlement.reject(new Error(reason));
}

function awaitAnswer(
  room: GameSessionRoom,
  settlement: Settlement,
  timers: Timers
): void {
  if (settlement.deadline !== null || settlement.done || !roomOnline(room))
    return;
  settlement.deadline = timers.setTimeout(
    () => settleConfirmation(settlement, timers, 'confirmation did not arrive'),
    CONFIRMATION_DEADLINE_MS
  );
}

function rejectedReason(
  result: Extract<RoomCommandResult, { readonly ok: false }>
): string {
  const fault = result.error;
  return 'reason' in fault ? (fault.reason ?? 'choice failed') : fault.type;
}

function inspectConfirmation(
  room: GameSessionRoom,
  settlement: Settlement,
  timers: Timers
): void {
  awaitAnswer(room, settlement, timers);
  const commandId = settlement.commandId;
  if (commandId === null) return;
  const answered = settlement.result;
  if (answered?.commandId === commandId && !answered.ok) {
    settleConfirmation(settlement, timers, rejectedReason(answered));
    return;
  }
  const fact = room
    .getLog()
    .map((entry) => gameSessionChangeAnswer(entry.event))
    .findLast((answer) => answer?.commandId === commandId);
  if (fact != null) settleConfirmation(settlement, timers, fact.reason);
}

function startConfirmation(
  args: ConfirmationArgs,
  room: GameSessionRoom,
  choice: GameSessionChoice,
  outcome: Pick<Settlement, 'resolve' | 'reject'>
): void {
  const timers = args.timers;
  const settlement: Settlement = {
    done: false,
    commandId: null,
    result: null,
    deadline: null,
    unsubscribers: [],
    pending: args.pending,
    cancel: () =>
      settleConfirmation(settlement, timers, 'game closed before confirmation'),
    resolve: outcome.resolve,
    reject: outcome.reject,
  };
  settlement.unsubscribers.push(
    room.subscribe(() => inspectConfirmation(room, settlement, timers))
  );
  settlement.unsubscribers.push(
    room.subscribeCommandResult((next) => {
      if (
        settlement.commandId !== null &&
        next.commandId !== settlement.commandId
      )
        return;
      settlement.result = next;
      inspectConfirmation(room, settlement, timers);
    })
  );
  awaitAnswer(room, settlement, timers);
  args.pending.add(settlement.cancel);
  settlement.commandId = room.dispatch(ChangeGameSession(choice));
  if (settlement.commandId === null)
    settleConfirmation(settlement, timers, lastErrorReason(room));
  else inspectConfirmation(room, settlement, timers);
}

export function confirmGameSessionChoice(
  args: ConfirmationArgs,
  choice: GameSessionChoice
): Promise<string | null> {
  const room = args.room;
  const local = confirmLocalChoice(args, choice);
  if (local !== null) return local;
  if (room === undefined) return Promise.reject(new Error('connection needed'));
  if (!roomOnline(room)) {
    if (!waitsForConnection(room, choice, args))
      return Promise.reject(new Error('connection needed'));
    args.onWaiting?.();
  }
  return new Promise<string | null>((resolve, reject) =>
    startConfirmation(args, room, choice, { resolve, reject })
  );
}
