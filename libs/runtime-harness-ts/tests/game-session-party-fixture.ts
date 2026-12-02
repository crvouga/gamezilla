import { QUORIDOR_HILL_PLAYABLE } from '@libs/quoridor-harness-ts/quoridor-playable';
import type { PublicGameSession } from '@libs/runtime-harness-ts/game-session-party-journey';
import type { JourneyHost } from '@libs/runtime-harness-ts/journey-types';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const game = QUORIDOR_HILL_PLAYABLE;
const rules = game.shared.turnGame.rules;

const BOT_REPLY_LIMIT = 64;
const ACTION_PREFIX = 'game-session-board-action-';
const REVIEW_MOVE_PREFIX = 'game-session-review-move-';
const BACK_TO_LIVE = 'game-session-back-to-live';
const WALL_COMMIT = 'game-session-board-wall-commit';

type PartyMode = 'ordinary' | 'reviewed' | 'rebased' | 'rollback';
type Actor = 'white' | 'black';
type PartyView = Omit<PublicGameSession, 'canMove'>;

type PartyState = {
  readonly mode: PartyMode;
  readonly moves: string[];
  readonly players: string[];
  view: PartyView;
  hostView: PartyView;
  reviewing: number | null;
  reviewed: boolean;
  returnsLive: number;
  rebased: boolean;
  ready: boolean;
  proposedWall: string | null;
  rejected: boolean;
};

function initialState(mode: PartyMode): PartyState {
  const view: PartyView = {
    position: rules.initial(),
    status: 'active',
    turn: 'white',
    outcome: '',
    ply: 0,
  };
  return {
    mode,
    moves: [],
    players: [],
    view,
    hostView: view,
    reviewing: null,
    reviewed: false,
    returnsLive: 0,
    rebased: false,
    ready: true,
    proposedWall: null,
    rejected: false,
  };
}

function accept(state: PartyState, action: string): void {
  const next = rules.play(
    state.view.position,
    action,
    state.moves.join(','),
    state.moves
  );
  if (next === null) throw new Error(`Illegal party move ${action}`);
  state.moves.push(action);
  state.view = {
    position: next.position,
    status: next.winner === null ? 'active' : 'completed',
    turn: next.turn,
    outcome: typeof next.winner === 'string' ? next.winner : '',
    ply: state.moves.length,
  };
}

function botTurnPending(view: PartyView): boolean {
  return view.status === 'active' && ['red', 'blue'].includes(view.turn);
}

function botChoice(state: PartyState): string {
  const bot = game.shared.automation.turns.choose(
    state.view.position,
    () => (state.mode === 'reviewed' && state.view.ply === 15 ? 0.75 : 0.25),
    null
  );
  if (bot === null) throw new Error('Bot has no action');
  return bot;
}

function playBotReplies(state: PartyState): void {
  for (
    let reply = 0;
    reply < BOT_REPLY_LIMIT && botTurnPending(state.view);
    reply += 1
  ) {
    accept(state, botChoice(state));
  }
  if (botTurnPending(state.view))
    throw new Error('The bot kept the turn past its reply limit');
}

function play(state: PartyState, actor: Actor, action: string): void {
  if (state.view.turn !== actor)
    throw new Error(`It is ${state.view.turn}'s turn`);
  state.players.push(actor);
  accept(state, action);
  playBotReplies(state);
  if (actor === 'white') state.hostView = state.view;
}

function waitFor(state: PartyState, actor: Actor, id: string): void {
  if (state.view.turn !== actor)
    throw new Error(`It is ${state.view.turn}'s turn`);
  if (!state.ready) throw new Error('The board is not ready for input');
  if (state.reviewing !== null)
    throw new Error('The reviewed board is read-only');
  if (!id.startsWith(ACTION_PREFIX)) return;
  const action = id.slice(ACTION_PREFIX.length);
  if (!rules.legal(state.view.position).includes(action))
    throw new Error(`${action} is disabled on the current board`);
}

function rollBack(state: PartyState, actor: Actor, ply: number): void {
  if (!(state.mode === 'rollback' && actor === 'black' && ply === 17)) return;
  state.moves.splice(15);
  const position = rules.replay(state.moves, state.moves.length);
  const next = rules.play(position, 'f5', state.moves.join(','), state.moves);
  if (next === null) throw new Error('The recorded bot move is illegal');
  state.moves.push('f5');
  state.view = {
    position: next.position,
    status: 'active',
    turn: 'white',
    outcome: '',
    ply: 16,
  };
  state.hostView = state.view;
  state.rejected = true;
}

function shownView(state: PartyState, actor: Actor): PartyView {
  return actor === 'white' ? state.hostView : state.view;
}

function reviewSixteenthPly(state: PartyState, shown: PartyView): void {
  if (state.mode !== 'reviewed' || state.reviewed || shown.ply !== 16) return;
  state.reviewed = true;
  state.reviewing = 15;
}

function snapshotOf(state: PartyState, shown: PartyView, actor: Actor): string {
  return JSON.stringify({
    ...shown,
    position:
      state.reviewing === null
        ? shown.position
        : rules.replay(state.moves, state.reviewing),
    canMove:
      state.ready &&
      shown.status === 'active' &&
      state.reviewing === null &&
      shown.turn === actor,
  });
}

function rebaseSixteenthPly(state: PartyState, shown: PartyView): void {
  if (state.mode !== 'rebased' || state.rebased || shown.ply !== 16) return;
  const prefix = state.moves.slice(0, 15);
  const position = rules.replay(prefix, prefix.length);
  const action = game.shared.automation.turns.choose(
    position,
    () => 0.75,
    null
  );
  if (action === null) throw new Error('The authoritative bot move is illegal');
  const next = rules.play(position, action, prefix.join(','), prefix);
  if (next === null) throw new Error('The authoritative bot move is illegal');
  state.moves[15] = action;
  state.view = { ...state.view, position: next.position };
  state.hostView = state.view;
  state.rebased = true;
}

function read(state: PartyState, actor: Actor): string {
  const shown = shownView(state, actor);
  reviewSixteenthPly(state, shown);
  const snapshot = snapshotOf(state, shown, actor);
  rebaseSixteenthPly(state, shown);
  return snapshot;
}

function pressKey(state: PartyState, actor: Actor, id: string): void {
  if (id === WALL_COMMIT) {
    if (state.proposedWall === null) throw new Error('No wall proposed');
    play(state, actor, state.proposedWall);
    state.proposedWall = null;
    return;
  }
  if (!id.startsWith(ACTION_PREFIX)) return;
  const action = id.slice(ACTION_PREFIX.length);
  if (action.length === 3) state.proposedWall = action;
  else play(state, actor, action);
}

function revealReviewMove(state: PartyState, actor: Actor, id: string): void {
  if (!id.startsWith(REVIEW_MOVE_PREFIX)) return;
  const ply = Number(id.slice(REVIEW_MOVE_PREFIX.length));
  rollBack(state, actor, ply);
  if (ply > state.view.ply) throw new Error(`Move ${ply} has not arrived`);
  if (actor === 'white' && ply > state.hostView.ply)
    state.hostView = state.view;
}

function partyDriver(state: PartyState, actor: Actor): Driver {
  return {
    kind: 'delayed-party',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id) =>
      partyNode(id, {
        read: () => read(state, actor),
        tap: () => {
          if (id !== BACK_TO_LIVE) return unused();
          state.reviewing = null;
          state.returnsLive += 1;
        },
        wait: () => waitFor(state, actor, id),
        key: () => pressKey(state, actor, id),
        shown: () =>
          (id === BACK_TO_LIVE && state.reviewing !== null) ||
          (id === 'game-session-error' && state.rejected),
        text: () =>
          id === 'game-session-error' && state.rejected
            ? 'That move is not legal in this position.'
            : '',
        visible: () => revealReviewMove(state, actor, id),
      }),
  };
}

export function delayedPartyHost(mode: PartyMode = 'ordinary') {
  const state = initialState(mode);
  const host: Pick<JourneyHost, 'act' | 'actAsGuest'> = {
    act: async (_name, gestures) => gestures(partyDriver(state, 'white')),
    actAsGuest: async (_name, gestures) =>
      gestures(partyDriver(state, 'black')),
  };
  return {
    host,
    players: state.players,
    moves: state.moves,
    returnsLive: () => state.returnsLive,
    rebased: () => state.rebased,
    rejected: () => state.rejected,
    setReady: (value: boolean) => {
      state.ready = value;
    },
    externalMove: (action: string) => {
      accept(state, action);
      state.hostView = state.view;
    },
  };
}

function unused(): never {
  throw new Error('Unexpected party gesture');
}

function partyNode(
  id: string,
  actions: {
    read(): string;
    tap(): void;
    wait(): void;
    key(): void;
    shown(): boolean;
    text(): string;
    visible(): void;
  }
): DriverNode {
  return {
    get: unused,
    attribute: async () => {
      if (id !== 'game-session-public') return unused();
      return actions.read();
    },
    tap: async () => actions.tap(),
    tapAt: unused,
    drag: unused,
    layout: unused,
    input: unused,
    selectFile: unused,
    clear: unused,
    key: async () => actions.key(),
    scroll: unused,
    wait: async () => actions.wait(),
    expect: {
      visible: async () => actions.visible(),
      hidden: unused,
      text: unused,
    },
    isVisible: async () => actions.shown(),
    text: async () => actions.text(),
  };
}
