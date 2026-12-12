import {
  CardTable,
  type CardTableCard,
  type CardTableHandCard,
  type CardTablePosition,
  type CardTableSeat,
} from '@pkgs/game-board-ui-client-ts/card-table';
import type { GameOptionFieldProps } from '@pkgs/game-ui-client-ts/game-option-field';
import type {
  SpaceGame,
  SpaceGameAction,
  SpaceGamePlay,
  SpaceGameSeat,
  SpacePerson,
} from '@pkgs/space-ui-client-ts/space-types';
import type { AvatarSeatColor } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';
import type { SpaceStoryViewpoint } from './space-story-viewpoint';

export type HeartsExampleMoment = 'picked' | 'taking';

export type HeartsExampleOptions = {
  viewer?: SpaceStoryViewpoint | undefined;
  moment?: HeartsExampleMoment | undefined;
  onAction?: ((id: string) => void) | undefined;
};

type Side = 'north' | 'west' | 'east' | 'south';

type SideFacts = {
  name: string;
  position: CardTablePosition;
  color: AvatarSeatColor;
  points: number;
};

const SIDES: Readonly<Record<Side, SideFacts>> = {
  north: { name: 'bob', position: 'top', color: 'player1', points: 12 },
  south: { name: 'You', position: 'bottom', color: 'player2', points: 5 },
  west: { name: 'Bot 1', position: 'left', color: 'player3', points: 20 },
  east: { name: 'Bot 2', position: 'right', color: 'player4', points: 3 },
};

export const HEARTS_EXAMPLE_PEOPLE: readonly SpacePerson[] = [
  {
    id: 'bob',
    kind: 'person',
    name: 'bob',
    host: true,
    initials: 'B',
    tintKey: 'bob',
  },
  {
    id: 'you',
    kind: 'person',
    name: 'ana',
    you: true,
    initials: 'A',
    tintKey: 'you',
  },
  { id: 'bot-1', kind: 'bot', name: 'Bot 1' },
  { id: 'bot-2', kind: 'bot', name: 'Bot 2' },
];

function viewerId(viewer: SpaceStoryViewpoint): string {
  return viewer === 'host' ? 'bob' : 'you';
}

function sideOfId(viewer: SpaceStoryViewpoint): Readonly<Record<string, Side>> {
  const other = viewer === 'host' ? 'you' : 'bob';
  return {
    [viewerId(viewer)]: 'south',
    [other]: 'north',
    'bot-1': 'west',
    'bot-2': 'east',
  };
}

function northName(viewer: SpaceStoryViewpoint): string {
  return viewer === 'host' ? 'ana' : 'bob';
}

const SUIT_SYMBOL: Readonly<Record<CardTableCard['suit'], string>> = {
  clubs: '♣',
  diamonds: '♦',
  spades: '♠',
  hearts: '♥',
};

const card = (
  rank: string,
  suit: CardTableCard['suit'],
  label: string
): CardTableCard => ({
  id: `${rank}${suit.slice(0, 1).toUpperCase()}`,
  rank,
  suit,
  suitName: suit,
  label,
});

const THREE_OF_SPADES = card('3', 'spades', 'Three of spades');

const HAND: readonly CardTableCard[] = [
  card('2', 'clubs', 'Two of clubs'),
  card('9', 'clubs', 'Nine of clubs'),
  card('4', 'diamonds', 'Four of diamonds'),
  card('J', 'diamonds', 'Jack of diamonds'),
  THREE_OF_SPADES,
  card('5', 'hearts', 'Five of hearts'),
  card('10', 'hearts', 'Ten of hearts'),
];

const TRICK: Readonly<Record<Side, CardTableCard | null>> = {
  north: card('Q', 'spades', 'Queen of spades'),
  west: card('7', 'spades', 'Seven of spades'),
  east: card('K', 'spades', 'King of spades'),
  south: null,
};

const PLAY_LABEL = `Play ${THREE_OF_SPADES.rank}${SUIT_SYMBOL[THREE_OF_SPADES.suit]}`;

function sideOf(
  person: SpacePerson,
  viewer: SpaceStoryViewpoint
): Side | undefined {
  return sideOfId(viewer)[person.id];
}

function points(side: Side): string {
  return `${String(SIDES[side].points)} points`;
}

function tableSeats(
  moment: HeartsExampleMoment,
  viewer: SpaceStoryViewpoint
): readonly CardTableSeat[] {
  const sides: readonly Side[] = ['south', 'west', 'north', 'east'];
  return sides.map((side) => {
    const facts = SIDES[side];
    const played =
      side === 'south' && moment === 'taking' ? THREE_OF_SPADES : TRICK[side];
    const held = played === null ? HAND.length : HAND.length - 1;
    return {
      position: facts.position,
      name: seatName(side, viewer),
      facts: [`${String(held)} cards`, points(side)],
      active: side === 'south' && moment === 'picked',
      played,
      testId: `space-hearts-seat-${side}`,
    };
  });
}

function seatName(side: Side, viewer: SpaceStoryViewpoint): string {
  if (side === 'north') return northName(viewer);
  return SIDES[side].name;
}

function handCards(moment: HeartsExampleMoment): readonly CardTableHandCard[] {
  const held =
    moment === 'taking'
      ? HAND.filter((c) => c.id !== THREE_OF_SPADES.id)
      : HAND;
  return held.map((c) => {
    const playable = moment === 'picked' && c.suit === 'spades';
    return {
      ...c,
      enabled: playable,
      selected: moment === 'picked' ? c.id === THREE_OF_SPADES.id : null,
      refusal:
        playable || moment === 'taking'
          ? undefined
          : 'You must follow suit with a spade.',
    };
  });
}

function HeartsBoard(props: {
  moment: HeartsExampleMoment;
  viewer: SpaceStoryViewpoint;
  status: string;
  onCard: (id: string) => void;
}): JSX.Element {
  return (
    <CardTable
      label="Hearts table"
      testId="space-hearts-table"
      center={props.status}
      centerSpokenOnly
      trick
      seats={tableSeats(props.moment, props.viewer)}
      hand={handCards(props.moment)}
      handLabel="Your hand"
      handWaiting={
        props.moment === 'taking' ? 'The trick is being taken' : undefined
      }
      cardTestId={(id) => `space-hearts-card-${id}`}
      onCard={props.onCard}
    />
  );
}

function playActions(
  moment: HeartsExampleMoment,
  press: (id: string) => void
): readonly SpaceGameAction[] {
  if (moment === 'taking') return [];
  return [
    { id: 'cancel', label: 'Cancel', onPress: () => press('cancel') },
    {
      id: 'play-card',
      label: PLAY_LABEL,
      emphasis: 'primary',
      onPress: () => press('play-card'),
    },
  ];
}

function seat(
  person: SpacePerson,
  moment: HeartsExampleMoment,
  viewer: SpaceStoryViewpoint
): SpaceGameSeat | undefined {
  const side = sideOf(person, viewer);
  if (side === undefined) return undefined;
  const facts = SIDES[side];
  return {
    color: facts.color,
    turn: side === 'south' && moment === 'picked',
    data: {
      value: `${String(facts.points)} pts`,
      description: points(side),
    },
  };
}

function heartsPlay(
  moment: HeartsExampleMoment,
  viewer: SpaceStoryViewpoint,
  press: (id: string) => void
): SpaceGamePlay {
  const status = moment === 'taking' ? 'Trick is in' : 'Your turn';
  return {
    status,
    detail: 'Hearts · trick 7 of 13',
    board: (
      <HeartsBoard
        moment={moment}
        viewer={viewer}
        status={status}
        onCard={(id) => press(`card-${id}`)}
      />
    ),
    actions: playActions(moment, press),
    waiting: 'The trick is being taken',
    seat: (person) => seat(person, moment, viewer),
  };
}

function heartsSettings(
  viewer: SpaceStoryViewpoint,
  press: (id: string) => void
): readonly GameOptionFieldProps[] {
  const readOnly = viewer === 'guest';
  return [
    {
      kind: 'choice',
      label: 'Players',
      readOnly,
      options: [{ value: '4', label: '4' }],
      value: '4',
      testId: 'space-hearts-players',
      onChange: () => press('players'),
    },
    {
      kind: 'choice',
      label: 'Bots',
      readOnly,
      options: [{ value: 'fill', label: '2 fill the empty seats' }],
      value: 'fill',
      testId: 'space-hearts-bots',
      onChange: () => press('bots'),
    },
  ];
}

export function heartsSpaceExample(
  options: HeartsExampleOptions = {}
): SpaceGame {
  const press = (id: string): void => options.onAction?.(id);
  const viewer = options.viewer ?? 'guest';
  return {
    key: 'hearts',
    name: 'Hearts',
    motif: 'cards',
    tagline: 'Avoid hearts and the queen of spades',
    players: { counts: [4], bots: true },
    setup: { settings: heartsSettings(viewer, press) },
    play: heartsPlay(options.moment ?? 'picked', viewer, press),
  };
}
