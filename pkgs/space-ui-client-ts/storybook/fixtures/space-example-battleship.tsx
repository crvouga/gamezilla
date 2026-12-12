import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  BattleshipTargetHeader,
  BattleshipWholeBoard,
} from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import {
  CellGridBoard,
  type CellGridCell,
  CellGridLegend,
  type CellGridLegendItem,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import type {
  SpaceGame,
  SpaceGameAction,
  SpaceGameSeat,
  SpacePerson,
} from '@pkgs/space-ui-client-ts/space-types';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import type { SpaceStoryViewpoint } from './space-story-viewpoint';

export type SpaceExampleBattleshipMoment = 'aimed' | 'theirShot';

export type SpaceExampleBattleshipOptions = {
  moment?: SpaceExampleBattleshipMoment | undefined;
  role?: SpaceStoryViewpoint | undefined;
  onAction?: ((id: string) => void) | undefined;
};

const COLUMNS = 'ABCDEFGHIJ'.split('');
const ROWS = Array.from({ length: 10 }, (_, index) => String(index + 1));
const AIMED = 'C4';

const HOST = 'bob';
const GUEST = 'you';

const OPPONENT_COPY: Readonly<
  Record<string, { waters: string; shot: string; waiting: string }>
> = {
  [HOST]: {
    waters: "bob's waters",
    shot: "bob's shot",
    waiting: 'bob is taking his shot',
  },
  [GUEST]: {
    waters: "ana's waters",
    shot: "ana's shot",
    waiting: 'ana is taking her shot',
  },
};

type Players = { viewer: string; opponent: string };

function players(role: SpaceStoryViewpoint): Players {
  return role === 'host'
    ? { viewer: HOST, opponent: GUEST }
    : { viewer: GUEST, opponent: HOST };
}

function opponentCopy(players: Players) {
  const copy = OPPONENT_COPY[players.opponent];
  if (copy === undefined) throw new Error('unknown opponent');
  return copy;
}

type Mark = 'ship' | 'miss' | 'hit' | 'sunk';

const TARGET_MARKS: Readonly<Record<string, Mark>> = {
  A1: 'miss',
  F2: 'miss',
  H7: 'miss',
  D9: 'miss',
  J5: 'miss',
  B5: 'sunk',
  B6: 'sunk',
  G2: 'sunk',
  G3: 'sunk',
  G4: 'sunk',
  E7: 'hit',
};

const OWN_MARKS: Readonly<Record<string, Mark>> = {
  A2: 'ship',
  B2: 'ship',
  C2: 'ship',
  D2: 'hit',
  E2: 'ship',
  H1: 'ship',
  H2: 'ship',
  H3: 'ship',
  H4: 'ship',
  C6: 'ship',
  D6: 'ship',
  E6: 'ship',
  J7: 'ship',
  J8: 'ship',
  J9: 'ship',
  A9: 'sunk',
  B9: 'sunk',
  A5: 'miss',
  F5: 'miss',
};

const LOOK: Readonly<
  Record<Mark, Pick<CellGridCell, 'glyph' | 'tone' | 'outlined'>>
> = {
  ship: { glyph: '■', tone: 'occupied' },
  miss: { glyph: '•', tone: 'quiet' },
  hit: { glyph: '✕', tone: 'alert' },
  sunk: { glyph: '✖', tone: 'critical', outlined: true },
};

const WORD: Readonly<Record<Mark, string>> = {
  ship: 'your ship',
  miss: 'miss',
  hit: 'hit',
  sunk: 'sunk',
};

const SHOT_KEY: readonly CellGridLegendItem[] = [
  { glyph: '•', tone: 'quiet', label: 'Miss' },
  { glyph: '✕', tone: 'alert', label: 'Hit' },
  { glyph: '✖', tone: 'critical', outlined: true, label: 'Sunk' },
];

const AFLOAT = { viewer: 4, opponent: 3 } as const;

function cellIds(): readonly string[] {
  return ROWS.flatMap((row) => COLUMNS.map((column) => `${column}${row}`));
}

function targetCell(
  id: string,
  moment: SpaceExampleBattleshipMoment
): CellGridCell {
  const mark = TARGET_MARKS[id];
  if (mark !== undefined) {
    return { id, ...LOOK[mark], label: `${id}: ${WORD[mark]}`, enabled: false };
  }
  const aimed = moment === 'aimed' && id === AIMED;
  return {
    id,
    glyph: aimed ? '◎' : '',
    tone: 'open',
    emphasis: aimed ? 'pending' : 'none',
    label: aimed ? `${id}: aimed` : `${id}: untried water`,
    enabled: moment === 'aimed',
  };
}

function ownCell(id: string): CellGridCell {
  const mark = OWN_MARKS[id];
  if (mark === undefined) {
    return {
      id,
      glyph: '',
      tone: 'open',
      label: `${id}: open water`,
      enabled: false,
    };
  }
  return { id, ...LOOK[mark], label: `${id}: ${WORD[mark]}`, enabled: false };
}

const TARGET_SHIPS: readonly BattleshipShipOverlayItem[] = [
  {
    ship: 'destroyer',
    col: 1,
    row: 4,
    length: 2,
    orientation: 'v',
    state: 'sunk',
  },
  {
    ship: 'cruiser',
    col: 6,
    row: 1,
    length: 3,
    orientation: 'v',
    state: 'sunk',
  },
];

const OWN_SHIPS: readonly BattleshipShipOverlayItem[] = [
  {
    ship: 'carrier',
    col: 0,
    row: 1,
    length: 5,
    orientation: 'h',
    state: 'afloat',
  },
  {
    ship: 'battleship',
    col: 7,
    row: 0,
    length: 4,
    orientation: 'v',
    state: 'afloat',
  },
  {
    ship: 'cruiser',
    col: 2,
    row: 5,
    length: 3,
    orientation: 'h',
    state: 'afloat',
  },
  {
    ship: 'submarine',
    col: 9,
    row: 6,
    length: 3,
    orientation: 'v',
    state: 'afloat',
  },
  {
    ship: 'destroyer',
    col: 0,
    row: 8,
    length: 2,
    orientation: 'h',
    state: 'sunk',
  },
];

function Waters(props: {
  heading: string;
  testId: string;
  surface: 'fleet' | 'target';
  ships: readonly BattleshipShipOverlayItem[];
  cells: readonly CellGridCell[];
  legend: readonly CellGridLegendItem[];
  onActivate?: ((id: string) => void) | undefined;
}): JSX.Element {
  return (
    <StackVertical gap="xs" align="center" width="full">
      <BattleshipTargetHeader>
        <P variant="caption">{props.heading}</P>
        <CellGridLegend label="Key" items={props.legend} />
      </BattleshipTargetHeader>
      <BattleshipWholeBoard>
        <CellGridBoard
          battleshipSurface={props.surface}
          battleshipShips={props.ships}
          fill
          label={props.heading}
          testId={props.testId}
          columnLabels={COLUMNS}
          rowLabels={ROWS}
          cells={props.cells}
          onActivate={props.onActivate}
        />
      </BattleshipWholeBoard>
    </StackVertical>
  );
}

function BattleshipSpaceBoard(props: {
  moment: SpaceExampleBattleshipMoment;
  targetHeading: string;
  onAim: (id: string) => void;
}): JSX.Element {
  const ids = cellIds();
  return (
    <StackVertical gap="lg" width="full">
      <Waters
        heading={props.targetHeading}
        testId="space-battleship-target"
        surface="target"
        ships={TARGET_SHIPS}
        cells={ids.map((id) => targetCell(id, props.moment))}
        legend={SHOT_KEY}
        onActivate={props.moment === 'aimed' ? props.onAim : undefined}
      />
      <Waters
        heading="Your fleet"
        testId="space-battleship-own"
        surface="fleet"
        ships={OWN_SHIPS}
        cells={ids.map(ownCell)}
        legend={[{ glyph: '■', tone: 'occupied', label: 'Ship' }, ...SHOT_KEY]}
      />
    </StackVertical>
  );
}

function surrender(press: (id: string) => void): SpaceGameAction {
  return {
    id: 'surrender',
    label: 'Surrender',
    tone: 'destructive',
    onPress: () => press('surrender'),
  };
}

function seat(
  person: SpacePerson,
  moment: SpaceExampleBattleshipMoment,
  players: Players
): SpaceGameSeat | undefined {
  const viewer = person.id === players.viewer;
  if (!viewer && person.id !== players.opponent) return undefined;
  const afloat = viewer ? AFLOAT.viewer : AFLOAT.opponent;
  return {
    color: viewer ? 'player1' : 'player2',
    turn: viewer === (moment === 'aimed'),
    data: {
      value: `${afloat} ships`,
      description: `${afloat} ships afloat`,
    },
  };
}

type Press = (id: string) => void;

function battleshipSetup(readOnly: boolean, press: Press): SpaceGame['setup'] {
  return {
    settings: [
      {
        kind: 'choice',
        label: 'Mode',
        readOnly,
        options: [{ value: 'classic', label: 'Classic' }],
        value: 'classic',
        onChange: () => press('mode'),
      },
      {
        kind: 'choice',
        label: 'Fleet',
        readOnly,
        options: [{ value: 'five', label: '5 ships each' }],
        value: 'five',
        onChange: () => press('fleet'),
      },
    ],
  };
}

function battleshipPlay(
  moment: SpaceExampleBattleshipMoment,
  sides: Players,
  copy: { waters: string; shot: string; waiting: string },
  press: Press
): SpaceGame['play'] {
  const aimed = moment === 'aimed';
  return {
    status: aimed ? `Aiming at ${AIMED}` : copy.shot,
    detail: 'Battleship · shot 17',
    get board(): JSX.Element {
      return (
        <BattleshipSpaceBoard
          moment={moment}
          targetHeading={copy.waters}
          onAim={press}
        />
      );
    },
    actions: aimed
      ? [
          surrender(press),
          {
            id: 'fire',
            label: `Fire at ${AIMED}`,
            emphasis: 'primary',
            onPress: () => press('fire'),
          },
        ]
      : [],
    waiting: aimed ? undefined : copy.waiting,
    seat: (person) => seat(person, moment, sides),
    personActions: (person) =>
      person.id === sides.viewer ? [surrender(press)] : [],
  };
}

export function spaceExampleBattleship(
  options?: SpaceExampleBattleshipOptions
): SpaceGame {
  const moment = options?.moment ?? 'aimed';
  const press: Press = (id) => options?.onAction?.(id);
  const role = options?.role ?? 'guest';
  const sides = players(role);
  return {
    key: 'battleship',
    name: 'Battleship',
    motif: 'fleet',
    tagline: 'Sink the hidden fleet',
    players: { counts: [2], bots: false },
    setup: battleshipSetup(role === 'guest', press),
    play: battleshipPlay(moment, sides, opponentCopy(sides), press),
  };
}
