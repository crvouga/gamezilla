import {
  type SpacePerson,
  SpacePersonAvatar,
} from '@libs/spaces-client-ts/space-person-view';
import {
  AVERY as AVERY_PERSON,
  JORDAN as JORDAN_PERSON,
  MORGAN as MORGAN_PERSON,
  ROBIN as ROBIN_PERSON,
} from '@libs/spaces-client-ts/spaces-story.example';
import type { GameOptionGroup } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { fn } from 'storybook/test';
import {
  FRAME_NO_NEXT,
  FRAME_NO_PLAY,
  FRAME_NO_TABLE,
} from './game-frame-empty';
import type {
  FrameHolder,
  FramePeople,
  FramePlaySeat,
  FrameRecord,
  FrameSeat,
  FrameSetup,
  FrameSetupSeat,
  FrameStatus,
} from './game-frame-view-types';
import type { GameSessionScreenViewProps } from './game-session-screen-view';

export const PEOPLE = {
  avery: '0b6a1c52-0000-4000-8000-000000000001',
  jordan: '0b6a1c52-0000-4000-8000-000000000002',
  morgan: '0b6a1c52-0000-4000-8000-000000000003',
  robin: '0b6a1c52-0000-4000-8000-000000000004',
} as const;

const SPACE_PEOPLE: ReadonlyMap<string, SpacePerson> = new Map([
  [PEOPLE.avery, AVERY_PERSON],
  [PEOPLE.jordan, JORDAN_PERSON],
  [PEOPLE.morgan, MORGAN_PERSON],
  [PEOPLE.robin, ROBIN_PERSON],
]);

export const STORY_PEOPLE: FramePeople = {
  avatar: (person, size) => {
    const known = SPACE_PEOPLE.get(person);
    return known === undefined ? undefined : (
      <SpacePersonAvatar person={known} size={size} />
    );
  },
};

const LOOKS = {
  white: { sideLabel: 'Red circle', swatch: { color: 'disc-one', mark: '●' } },
  black: {
    sideLabel: 'Yellow diamond',
    swatch: { color: 'disc-two', mark: '◆' },
  },
  red: { sideLabel: 'Third seat', swatch: { color: 'player2', mark: '▲' } },
  blue: { sideLabel: 'Fourth seat', swatch: { color: 'player3', mark: '■' } },
} as const satisfies Record<GameSide, Pick<FrameSeat, 'sideLabel' | 'swatch'>>;

export function person(name: keyof typeof PEOPLE): FrameHolder {
  return { kind: 'person', person: PEOPLE[name] };
}

export function seat(
  side: GameSide,
  holder: FrameHolder,
  plainName: string,
  clock: FrameSeat['clock'] = null
): FrameSeat {
  return { side, ...LOOKS[side], holder, plainName, clock };
}

export function playSeat(
  base: FrameSeat,
  over: Partial<FramePlaySeat> = {}
): FramePlaySeat {
  return {
    ...base,
    stat: null,
    state: null,
    standIn: false,
    committed: false,
    choosing: false,
    facts: [],
    deciding: false,
    reclaim: false,
    ...over,
  };
}

export function setupSeat(
  base: FrameSeat,
  over: Partial<FrameSetupSeat> = {}
): FrameSetupSeat {
  return {
    ...base,
    host: false,
    visiting: false,
    own: false,
    ready: false,
    invitation: null,
    canSit: false,
    canLeave: false,
    choices: null,
    ...over,
  };
}

export const AVERY = seat('white', person('avery'), 'avery');
export const JORDAN = seat('black', person('jordan'), 'jordan_plays');
export const MORGAN = seat('white', person('morgan'), 'morgan');
export const WATCHED_LINEUP =
  'Red circle: morgan. Yellow diamond: jordan_plays.';

export const STANDINGS = [
  {
    id: 'white',
    place: 1,
    name: 'avery',
    holder: person('avery'),
    score: null,
    you: true,
    testId: 'game-session-standing-white',
    readiness: null,
  },
  {
    id: 'black',
    place: 2,
    name: 'jordan_plays',
    holder: person('jordan'),
    score: null,
    you: false,
    testId: 'game-session-standing-black',
    readiness: null,
  },
] as const;

export const BOT = seat(
  'black',
  { kind: 'bot', level: 'medium' },
  'Bot (medium)'
);

export function status(over: Partial<FrameStatus> = {}): FrameStatus {
  return {
    lineup: 'Red circle: avery. Yellow diamond: jordan_plays.',
    description: 'Red circle to move.',
    plainTurn: true,
    emphasis: 'yours',
    tone: 'neutral',
    sending: false,
    minutes: 0,
    increment: 0,
    ...over,
  };
}

export function record(moves: readonly string[]): FrameRecord {
  return {
    earlier: [],
    selection: 'live',
    turns: true,
    moves,
    perTurn: 2,
    movers: moves.map((_, index) => LOOKS[index % 2 === 0 ? 'white' : 'black']),
    moveHeading: 'Column',
    displayedPly: moves.length,
    error: '',
    history: true,
  };
}

export function setup(
  seats: readonly FrameSetupSeat[],
  over: Partial<FrameSetup> = {}
): FrameSetup {
  return {
    viewerNotice: null,
    takeSeat: null,
    seats,
    privateSetup: null,
    options: null,
    start: {
      reason: null,
      hostStarts: false,
      readiness: { ready: true, blocked: false },
      canStart: true,
    },
    ...over,
  };
}

export const RULE_OPTIONS: readonly GameOptionGroup[] = [
  {
    kind: 'count',
    id: 'rounds',
    label: () => 'Rounds',
    min: 1,
    max: 5,
    default: 3,
    read: () => 3,
    encode: (value) => `rounds:${String(value)}`,
  },
];

function columnRecord(moves: readonly number[]): readonly string[] {
  return moves.map((column) => String(column + 1));
}

export const MID_GAME_MOVES = [3, 3, 4, 2, 2, 4, 5, 1];
export const OPPONENT_TURN_MOVES = MID_GAME_MOVES.slice(0, 7);
export const MID_GAME_RECORD = columnRecord(MID_GAME_MOVES);
export const YOUR_TURN_MOVES = [3, 3, 2, 4, 4, 5, 2, 1, 6, 3];
export const YOUR_TURN_RECORD = columnRecord(YOUR_TURN_MOVES);
export const WON_MOVES = [3, 2, 3, 2, 3, 2, 3];
export const WON_LINE = [3, 10, 17, 24];
export const WON_RECORD = columnRecord(WON_MOVES);

const resolved = () => fn(() => Promise.resolve());

export function frameArgs(): GameSessionScreenViewProps {
  return {
    title: 'Connect Four',
    ruleReminder: 'Four in a row counts across, down, or diagonally.',
    goal: 'Line up four discs in a row before your opponent does.',
    phase: 'none',
    viewerSide: 'white',
    watchers: 0,
    connection: 'online',
    error: '',
    stopped: false,
    status: null,
    canCreate: true,
    quickStart: true,
    sides: ['white', 'black'],
    opponents: [
      { person: PEOPLE.jordan, plainName: 'jordan_plays', disabled: false },
      { person: PEOPLE.morgan, plainName: 'morgan', disabled: false },
    ],
    setup: null,
    table: FRAME_NO_TABLE,
    play: FRAME_NO_PLAY,
    result: null,
    next: FRAME_NO_NEXT,
    record: null,
    people: STORY_PEOPLE,
    onChoose: resolved(),
    onReady: resolved(),
    onStartBots: resolved(),
    onChallenge: resolved(),
    onRandomSetup: resolved(),
    onBack: fn(),
    onSeek: fn(),
    onReturnLive: fn(),
    onSelectRecord: fn(),
    onOpenHistory: fn(),
    place: { screen: 'home' },
    onOpen: fn(),
    onClose: fn(),
  };
}

export const FRAME_CONTROLS_EXCLUDE = [
  'place',
  'board',
  'setupBoard',
  'boardState',
  'people',
  'denial',
  'setup',
  'table',
  'play',
  'result',
  'next',
  'record',
  'status',
];

export const FRAME_PLAYING: Partial<GameSessionScreenViewProps> = {
  phase: 'active',
  place: { screen: 'stage' },
  viewerSide: 'white',
  status: status(),
  table: {
    shape: 'strip',
    near: playSeat(AVERY, { deciding: true }),
    others: [playSeat(JORDAN)],
  },
  play: { ...FRAME_NO_PLAY, canOfferDraw: true, canResign: true },
  record: record(MID_GAME_RECORD),
};

export const FRAME_HELD: Partial<GameSessionScreenViewProps> = {
  ...FRAME_PLAYING,
  status: status({ emphasis: 'neutral' }),
  table: {
    shape: 'strip',
    near: playSeat(AVERY),
    others: [playSeat(JORDAN)],
  },
  play: { ...FRAME_NO_PLAY, heldOfferDraw: true, heldResign: true },
};

export const FRAME_OVER: Partial<GameSessionScreenViewProps> = {
  phase: 'completed',
  place: { screen: 'result' },
  viewerSide: 'white',
  status: status({
    description: 'Red circle wins by four in a row.',
    emphasis: 'neutral',
  }),
  table: { shape: 'strip', near: playSeat(AVERY), others: [playSeat(JORDAN)] },
  play: FRAME_NO_PLAY,
  next: { plays: true, canCreate: true, reviewable: true },
  record: record(WON_RECORD),
  result: {
    headline: 'You won',
    note: null,
    scoreLabel: null,
    standings: STANDINGS,
  },
};
