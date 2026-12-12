import {
  AVERY,
  JORDAN,
  MORGAN,
  ROBIN,
} from '@libs/spaces-client-ts/spaces-story.example';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import {
  frameOffersDraws,
  type GameFrameBoardProps,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  GameBoardProps,
  GamePresentation,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import type {
  GameSide,
  GameWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { createSignal, merge, Show, untrack } from 'solid-js';
import { fn } from 'storybook/test';
import { FramePrivateSetupSheet } from './game-frame-agreed-view';
import { FrameStory } from './game-frame-board.example';
import { FRAME_NO_NEXT, FRAME_NO_PLAY } from './game-frame-empty';
import { frameSwatch } from './game-frame-look';
import { frameActionItems, useDeviceBoardProps } from './game-frame-play';
import { FRAME_CONFIGURING } from './game-frame-setup-story.example';
import { frameArgs, PEOPLE, record, setup } from './game-frame-story.example';
import type {
  FrameClock,
  FrameConnection,
  FramePhase,
  FramePlay,
  FramePlaySeat,
  FrameRecord,
  FrameResult,
  FrameStatus,
  FrameTable,
} from './game-frame-view-types';

export type GameTablePresentation = Omit<GamePresentation<JSX.Element>, 'id'>;

export function boardArgs(
  position: string,
  overrides: Partial<GameBoardProps> = {}
): GameBoardProps {
  return {
    position,
    orientation: 'white',
    interactive: false,
    sound: false,
    syncKey: 0,
    onAction: fn(),
    testId: 'game-session-board',
    setup: null,
    hand: null,
    committed: [],
    commitment: null,
    ...overrides,
  };
}

export const BOARD_CONTROLS_EXCLUDE = [
  'simulation',
  'onAction',
  'committed',
] as const;

export type GameTableStory = {
  readonly title?: string;
  readonly error?: string;
  readonly viewer?: GameSide | null;
  readonly turn?: GameSide | null;
  readonly ending?:
    | {
        readonly winner: GameWinner;
        readonly reason: string;
      }
    | undefined;
  readonly moves?: readonly string[];
  readonly turns?: boolean;
  readonly seatedMoves?: boolean;
  readonly sending?: boolean;
  readonly timed?:
    | {
        readonly minutes: number;
        readonly increment: number;
        readonly clocks: Readonly<Partial<Record<GameSide, string>>>;
      }
    | undefined;
  readonly connection?: FrameConnection | undefined;
  readonly drawOfferedBy?: GameSide | undefined;
};

const HOLDERS = {
  white: { id: PEOPLE.avery, name: AVERY.name },
  black: { id: PEOPLE.jordan, name: JORDAN.name },
  red: { id: PEOPLE.morgan, name: MORGAN.name },
  blue: { id: PEOPLE.robin, name: ROBIN.name },
} as const satisfies Record<GameSide, { id: string; name: string }>;

type StoryBoardProps = GameBoardProps & { readonly livePosition?: string };

type TableProps = GameTableStory & {
  readonly presentation: GameTablePresentation;
  readonly sides: readonly GameSide[];
  readonly board: StoryBoardProps;
};

function viewerOf(props: TableProps): GameSide | null {
  return props.viewer === undefined ? props.board.orientation : props.viewer;
}

function seatClock(props: TableProps, side: GameSide): FrameClock | null {
  const value = props.timed?.clocks[side];
  if (value === undefined) return null;
  return { value, active: props.ending === undefined && side === props.turn };
}

function playSeat(props: TableProps, side: GameSide): FramePlaySeat {
  const seats = props.presentation.frame.seats;
  const position = props.board.position;
  return {
    side,
    sideLabel: props.presentation.sideLabel(side),
    holder: { kind: 'person', person: HOLDERS[side].id },
    plainName: HOLDERS[side].name,
    swatch: frameSwatch(seats.look(side)),
    clock: seatClock(props, side),
    stat: seats.stat(position, side),
    state: seats.out(position, side) ? { kind: 'out', label: 'Out' } : null,
    standIn: false,
    committed: props.board.committed.includes(side),
    choosing: false,
    facts: seats.facts(position, side, props.board.committed),
    deciding:
      props.ending === undefined &&
      side === props.turn &&
      !(props.sending === true && side === viewerOf(props)),
    reclaim: false,
  };
}

function tableLineup(props: TableProps): string {
  return props.sides
    .map(
      (side) => `${props.presentation.sideLabel(side)}: ${HOLDERS[side].name}.`
    )
    .join(' ');
}

function tableDescription(props: TableProps, own: string | null): string {
  const ending = props.ending;
  if (ending !== undefined)
    return props.presentation.endingDescription(ending.reason) ?? '';
  const turn = props.turn ?? null;
  return (
    own ??
    (turn === null ? '' : `${props.presentation.sideLabel(turn)} to move.`)
  );
}

function tableEmphasis(
  props: TableProps,
  viewer: GameSide | null
): FrameStatus['emphasis'] {
  const turn = props.turn ?? null;
  return props.ending === undefined && turn === viewer && props.sending !== true
    ? 'yours'
    : 'neutral';
}

function tableStatus(props: TableProps): FrameStatus {
  const viewer = viewerOf(props);
  const own = props.presentation.frame.turnStatus(
    props.board.position,
    viewer,
    props.board.committed,
    (side) => HOLDERS[side].name
  );
  return {
    lineup: tableLineup(props),
    description: tableDescription(props, own),
    plainTurn:
      props.ending === undefined &&
      own === null &&
      (props.turn ?? null) !== null,
    emphasis: tableEmphasis(props, viewer),
    tone: 'neutral',
    sending: props.sending === true || props.connection === 'waiting',
    minutes: props.timed?.minutes ?? 0,
    increment: props.timed?.increment ?? 0,
    target: props.presentation.frame.target?.(props.board.position),
  };
}

function tableResult(
  props: TableProps,
  ending: NonNullable<GameTableStory['ending']>
): FrameResult {
  const viewer = viewerOf(props);
  const summary = props.presentation.frame.result(
    props.board.position,
    ending.winner
  );
  const winners = summary.standings
    .filter((standing) => standing.place === 1)
    .map((standing) => standing.side);
  const names = winners.map((side) => HOLDERS[side].name).join(' and ');
  const headline = (): string => {
    if (winners.length === props.sides.length) return 'The game was drawn';
    if (viewer !== null && winners.includes(viewer)) return 'You won';
    return `${names} won`;
  };
  return {
    headline: headline(),
    note: null,
    scoreLabel: summary.scoreLabel,
    standings: summary.standings.map((standing) => ({
      id: standing.side,
      place: standing.place,
      name: HOLDERS[standing.side].name,
      holder: { kind: 'person', person: HOLDERS[standing.side].id },
      score: standing.score,
      you: standing.side === viewer,
      testId: `game-session-standing-${standing.side}`,
      readiness: null,
    })),
  };
}

function withLine(status: FrameStatus, line: string | null): FrameStatus {
  return line === null
    ? status
    : { ...status, description: line, plainTurn: false };
}

function tableRecord(props: TableProps): FrameRecord {
  const moves = props.moves ?? [];
  const movers = props.sides.map((side) => ({
    sideLabel: props.presentation.sideLabel(side),
    swatch: frameSwatch(props.presentation.frame.seats.look(side)),
  }));
  return {
    ...record(moves),
    turns: props.turns ?? true,
    moveHeading: props.presentation.moveHeading?.() ?? '',
    firstTurnSample: props.presentation.frame.firstTurnSample?.map(
      (sample) => ({ label: sample.label, swatch: frameSwatch(sample.look) })
    ),
    outline: props.presentation.frame.outline?.(props.board.position) ?? [],
    perTurn: props.seatedMoves === false ? 1 : movers.length,
    movers: moves.flatMap((_, index) => {
      if (props.seatedMoves === false) return [];
      const mover = movers[index % movers.length];
      return mover === undefined ? [] : [mover];
    }),
  };
}

function reviewableTable(props: TableProps, viewer: () => GameSide | null) {
  const [reviewing, setReviewing] = createSignal(false);
  return { session: sessionBoard(props, viewer, reviewing), setReviewing };
}

function tableShape(props: TableProps): FrameTable['shape'] {
  if (props.presentation.frame.boardSeats === true) return 'board';
  return props.sides.length > 2 ? 'rail' : 'strip';
}

function tableDrawOffer(
  props: TableProps,
  seated: boolean
): Partial<Pick<FramePlay, 'drawOffered' | 'drawOfferer' | 'canAnswerDraw'>> {
  const by = props.drawOfferedBy;
  if (by === undefined) return {};
  return {
    drawOffered: true,
    drawOfferer: { person: HOLDERS[by].id, plainName: HOLDERS[by].name },
    canAnswerDraw: seated,
  };
}

function tablePlay(
  props: TableProps,
  seated: boolean,
  actions: Parameters<typeof frameActionItems>[0]
): FramePlay {
  return {
    ...FRAME_NO_PLAY,
    ...tableDrawOffer(props, seated),
    canOfferDraw:
      seated &&
      frameOffersDraws(props.presentation.frame, props.board.position) &&
      props.drawOfferedBy === undefined,
    canResign: seated,
    ...frameActionItems(actions, props.board.testId),
  };
}

function sessionBoard(
  props: TableProps,
  viewer: () => GameSide | null,
  reviewing: () => boolean
) {
  return untrack(() => {
    const board: GameFrameBoardProps = merge(props.board, {
      get hand() {
        return reviewing() ? null : props.board.hand;
      },
      get interactive() {
        return !reviewing() && props.board.interactive;
      },
      get position() {
        return props.board.livePosition ?? props.board.position;
      },
      get viewer() {
        return viewer();
      },
      get seats() {
        return props.sides.map((side) => ({
          side,
          look: props.presentation.frame.seats.look(side),
          name: HOLDERS[side].name,
        }));
      },
    });
    return props.presentation.frame.createBoard(
      useDeviceBoardProps(board, () => props.presentation.canFlip)
    );
  });
}

function tableSeats(props: TableProps, near: GameSide): FrameTable {
  return {
    shape: tableShape(props),
    compactInset: props.presentation.frame.compactInset,
    near: playSeat(props, near),
    others: props.sides
      .filter((side) => side !== near)
      .map((side) => playSeat(props, side)),
  };
}

function GameFrameTable(props: TableProps): JSX.Element {
  const device = useSpaceSessionStatus();
  const viewer = (): GameSide | null => viewerOf(props);
  const { session, setReviewing } = reviewableTable(props, viewer);
  const near = (): GameSide => viewer() ?? props.board.orientation;
  const over = (): boolean => props.ending !== undefined;
  const seated = (): boolean => viewer() !== null && !over();
  const phase = (): FramePhase => (over() ? 'completed' : 'active');
  return (
    <FrameStory
      {...frameArgs()}
      title={props.title ?? props.presentation.name()}
      goal={props.presentation.goal?.()}
      ruleReminder={props.presentation.ruleReminder?.()}
      error={props.error ?? ''}
      boardFit={props.presentation.frame.boardFit}
      canFlip={props.presentation.canFlip}
      boardAlign={props.presentation.frame.boardAlign}
      boardWorkspace={props.presentation.frame.boardWorkspace === true}
      connection={props.connection ?? 'online'}
      phase={phase()}
      viewerSide={viewer()}
      status={withLine(
        tableStatus(props),
        over() ? null : (session.line?.() ?? null)
      )}
      table={tableSeats(props, near())}
      play={tablePlay(props, seated(), session.actions())}
      result={
        props.ending === undefined ? null : tableResult(props, props.ending)
      }
      next={
        over()
          ? { plays: viewer() !== null, canCreate: true, reviewable: true }
          : FRAME_NO_NEXT
      }
      record={tableRecord(props)}
      onReviewing={setReviewing}
      board={
        <>
          <session.Board />
          <Show when={!device?.readOnly && session.controls}>
            {(controls) => controls()()}
          </Show>
        </>
      }
    />
  );
}

export function renderGameTable(
  presentation: GameTablePresentation,
  sides: readonly GameSide[],
  args: StoryBoardProps,
  context: { readonly parameters: Readonly<Record<string, unknown>> }
): JSX.Element {
  const table = context.parameters['table'] ?? {};
  return (
    <GameFrameTable
      presentation={presentation}
      sides={sides}
      board={args}
      {...table}
    />
  );
}

export function GameSetupPlace(props: {
  readonly title: string;
  readonly setupBoard: JSX.Element;
  readonly complete?: boolean | undefined;
  readonly locked?: boolean | undefined;
}): JSX.Element {
  const complete = (): boolean => props.complete === true;
  const locked = (): boolean => props.locked === true;
  return (
    <FramePrivateSetupSheet
      {...frameArgs()}
      {...FRAME_CONFIGURING}
      mode="vs-human"
      onConfirm={() => undefined}
      own={{ complete: false, locked: false }}
      open
      onClose={() => undefined}
      title={props.title}
      setup={setup(FRAME_CONFIGURING.setup?.seats ?? [], {
        privateSetup: { complete: complete(), locked: locked() },
        start: {
          reason: { kind: 'unready', count: 1 },
          hostStarts: false,
          readiness: { ready: locked(), blocked: !complete() },
          canStart: true,
        },
      })}
      setupBoard={props.setupBoard}
    />
  );
}

const MAX_LABEL_TEXT_NODES = 10_000;

function addTextLineTops(doc: Document, node: Node, tops: Set<number>): void {
  const range = doc.createRange();
  range.selectNodeContents(node);
  for (const rect of range.getClientRects())
    if (rect.width > 0 && rect.height > 0) tops.add(Math.round(rect.top));
}

export function textLineTops(label: Element): Set<number> {
  const doc = label.ownerDocument;
  const walker = doc.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  const tops = new Set<number>();
  for (let visited = 0; visited < MAX_LABEL_TEXT_NODES; visited++) {
    const node = walker.nextNode();
    if (node === null) return tops;
    addTextLineTops(doc, node, tops);
  }
  throw new RangeError(
    `label has more than ${MAX_LABEL_TEXT_NODES} text nodes`
  );
}
