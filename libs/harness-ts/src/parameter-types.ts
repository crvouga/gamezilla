import type { ParameterTypeSpec } from '@pkgs/gherkin-shared-ts/registry';

export const ACTOR_IDS = {
  Alice: 'alice',
  Bob: 'bob',
  Carol: 'carol',
  Dave: 'dave',
  Eve: 'eve',
  White: 'white',
  Black: 'black',
  Cedar: 'cedar',
} as const;

export type ActorName = keyof typeof ACTOR_IDS;
export type Actor = (typeof ACTOR_IDS)[ActorName];

export const PUZZLE_POSITIONS = {
  'the start': 'start',
  'the start of the puzzle': 'start',
  'the end of the line': 'end',
  'the position before the last move': 'before-last',
  'the first move of the line': 'first',
} as const;
export type PuzzleLinePoint =
  | (typeof PUZZLE_POSITIONS)[keyof typeof PUZZLE_POSITIONS]
  | 'continuation';

function lookupTable<Value>(
  table: Readonly<Record<string, Value>>
): (key: string) => Value | undefined {
  const entries = new Map<string, Value>(Object.entries(table));
  return (key) => entries.get(key);
}

const actorByName = lookupTable(ACTOR_IDS);

export function actorId(name: string): Actor {
  const id = actorByName(name);
  if (id === undefined) {
    throw new Error(
      `unknown actor "${name}" (one of ${Object.keys(ACTOR_IDS).join(', ')})`
    );
  }
  return id;
}

export const PUZZLE_FINISHES = {
  'solving it cleanly': 'clean',
  'taking a hint, then solving it': 'hintThenSolve',
  'playing a wrong move, retrying, then solving it': 'wrongRetrySolve',
  'showing the solution': 'showSolution',
  'skipping it': 'skip',
} as const;

export type PuzzleFinishName =
  (typeof PUZZLE_FINISHES)[keyof typeof PUZZLE_FINISHES];

const finishByText = lookupTable(PUZZLE_FINISHES);
const puzzlePositionByText = lookupTable(PUZZLE_POSITIONS);

export function puzzleFinish(text: string): PuzzleFinishName {
  const finish = finishByText(text);
  if (finish === undefined) throw new Error(`no way to finish by "${text}"`);
  return finish;
}

export const HEARTS_SEATS = {
  South: 'white',
  West: 'black',
  North: 'red',
  East: 'blue',
} as const;

const heartsSeatByName = lookupTable(HEARTS_SEATS);

const HEARTS_DEALS = ['first', 'second', 'third', 'fourth', 'fifth'];

const RANK_NAMES: Readonly<Record<string, string>> = {
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: 'T',
  jack: 'J',
  queen: 'Q',
  king: 'K',
  ace: 'A',
};
const SUIT_NAMES: Readonly<Record<string, string>> = {
  clubs: 'C',
  diamonds: 'D',
  spades: 'S',
  hearts: 'H',
};
const CARD_RANK = `(?:${Object.keys(RANK_NAMES).join('|')})`;
const CARD_SUIT = `(?:${Object.keys(SUIT_NAMES).join('|')})`;
const CARD_GROUP = `the ${CARD_RANK}(?:(?:, | and )${CARD_RANK})* of ${CARD_SUIT}`;

function cardsNamed(text: string): string[] {
  return text.split(/ and (?=the )/).flatMap((group) => {
    const [, ranks = '', suit = ''] = /^the (.+) of (\w+)$/.exec(group) ?? [];
    return ranks
      .split(/, | and /)
      .map((rank) => `${RANK_NAMES[rank] ?? '?'}${SUIT_NAMES[suit] ?? '?'}`);
  });
}

export const PARAMETER_TYPES: readonly ParameterTypeSpec[] = [
  {
    name: 'puzzleAnimation',
    regexp: /with animation|without animation/,
    transformer: (text: string) => text === 'with animation',
  },
  {
    name: 'puzzleProgress',
    regexp: /before|after/,
    transformer: (text: string) =>
      text === 'before' ? 'start' : 'continuation',
  },
  {
    name: 'puzzlePosition',
    regexp: new RegExp(Object.keys(PUZZLE_POSITIONS).join('|')),
    transformer: (text: string) => puzzlePositionByText(text),
  },
  {
    name: 'usernameRefusal',
    regexp:
      /it is shorter than 3 characters|it is longer than 32 characters|it contains characters other than letters, numbers and _|the name is not allowed|their username was changed recently|their device is offline|another person already has that name/,
    transformer: (text: string) => text,
  },
  {
    name: 'competingFinish',
    regexp: /clean solve|wrong then solve/,
    transformer: (text: string) =>
      text === 'clean solve' ? 'clean' : 'wrongRetrySolve',
  },
  {
    name: 'puzzleCommandAttempt',
    regexp:
      /tries another move after finishing|tries another move before retrying|tries to show the solution after finishing|tries to take a hint after finishing|tries to skip after finishing|tries a move from that earlier position|tries a hint from that earlier position|tries to take a hint before retrying|tries to see the solution move before a hint|tries the first hint again|tries to review an earlier puzzle position/,
    transformer: (text: string) =>
      text.includes('show the solution')
        ? 'show-line'
        : text.includes('review')
          ? 'step'
          : text.includes('solution')
            ? 'solution'
            : text.includes('hint')
              ? 'hint'
              : text.includes('skip')
                ? 'skip'
                : 'move',
  },
  {
    name: 'puzzleRefusal',
    regexp:
      /the puzzle is over|they are reviewing an earlier position|a retry is needed|the first hint is needed|the first hint is already taken|the puzzle was skipped/,
    transformer: (text: string) => text,
  },
  {
    name: 'feedbackDetail',
    regexp:
      /what happened|what was expected|reproduction steps|a description|an improvement/,
    transformer: (value: string) => value,
  },
  {
    name: 'feedbackKind',
    regexp: /a feature request|a gap|polish/,
    transformer: (value: string) => value,
  },
  {
    name: 'actor',
    regexp: new RegExp(Object.keys(ACTOR_IDS).join('|')),
    transformer: (name: string) => actorId(name),
  },
  {
    name: 'username',
    regexp: /@[a-z0-9_]+/,
    transformer: (text: string) => text.slice(1),
  },
  {
    name: 'person',
    regexp: new RegExp(`${Object.keys(ACTOR_IDS).join('|')}|@[a-z0-9_]+`),
    transformer: (text: string) =>
      text.startsWith('@') ? text.slice(1) : actorId(text),
  },
  {
    name: 'provider',
    regexp: /Google|Apple/,
    transformer: (text: string) => text.toLowerCase(),
  },
  {
    name: 'methods',
    regexp: /Google and Apple|Google|Apple/,
    transformer: (text: string) =>
      text
        .split(' and ')
        .map((name) => name.toLowerCase())
        .sort(),
  },
  {
    name: 'direction',
    regexp: /back|forward/,
    transformer: (text: string) => text,
  },
  {
    name: 'end',
    regexp: /start|end/,
    transformer: (text: string) => text,
  },
  {
    name: 'device',
    regexp: new RegExp(
      `(?:${Object.keys(ACTOR_IDS).join('|')})'s (?:app|phone|tablet)`
    ),
    transformer: (text: string) => {
      const [name = '', kind = ''] = text.split("'s ");
      return { actor: actorId(name), kind };
    },
  },
  {
    name: 'deviceKind',
    regexp: /phone|tablet/,
    transformer: (text: string) => text,
  },
  {
    name: 'finish',
    regexp: new RegExp(Object.keys(PUZZLE_FINISHES).join('|')),
    transformer: (text: string) => puzzleFinish(text),
  },
  {
    name: 'squares',
    regexp: /[a-h][1-8](?:(?:, | and )[a-h][1-8])*/,
    transformer: (text: string) => text.split(/, | and /).sort(),
  },
  {
    name: 'ratings',
    regexp: /\d{3,4}(?:(?:, | and )\d{3,4})+/,
    transformer: (text: string) =>
      text.split(/, | and /).map((rating) => Number.parseInt(rating, 10)),
  },
  {
    name: 'chessSide',
    regexp: /White|Black/,
    transformer: (text: string) => text,
  },
  {
    name: 'chessPiece',
    regexp: /pawn|knight|bishop|rook|queen|king/,
    transformer: (text: string) => text,
  },
  {
    name: 'fourDirection',
    regexp: /horizontal|vertical|ascending diagonal|descending diagonal/,
    transformer: (text: string) => text,
  },
  {
    name: 'gameSide',
    regexp: /first side|second side/,
    transformer: (text: string) => (text === 'first side' ? 'white' : 'black'),
  },
  {
    name: 'gameParticipants',
    regexp:
      /two ready people|a ready person on the first side and a bot on the second side|a bot on the first side and a ready person on the second side/,
    transformer: (text: string) => text,
  },
  {
    name: 'tiles',
    regexp:
      /seven [A-Z] tiles|(?:[A-Z]|a blank)(?:(?:, | and )(?:[A-Z]|a blank))*/,
    transformer: (text: string) =>
      text.startsWith('seven ')
        ? (text[6] ?? '').repeat(7)
        : text
            .split(/, | and /)
            .map((tile) => (tile === 'a blank' ? '?' : tile))
            .join(''),
  },
  {
    name: 'tileWord',
    regexp: /[A-Z]{2,15}/,
    transformer: (text: string) => text,
  },
  {
    name: 'boardSquare',
    regexp: /[a-o](?:1[0-5]|[1-9])/,
    transformer: (text: string) => text,
  },
  {
    name: 'wordSpan',
    regexp: /[A-Z]{2,15} from [a-o](?:1[0-5]|[1-9]) to [a-o](?:1[0-5]|[1-9])/,
    transformer: (text: string) => {
      const [word = '', , from = '', , to = ''] = text.split(' ');
      return { word, from, to };
    },
  },
  {
    name: 'tilePlacements',
    regexp:
      /[A-Z] on [a-o](?:1[0-5]|[1-9])(?: and [A-Z] on [a-o](?:1[0-5]|[1-9]))*/,
    transformer: (text: string) =>
      text.split(' and ').map((entry) => {
        const [letter = '', , square = ''] = entry.split(' ');
        return { letter, square };
      }),
  },
  {
    name: 'wordTilesRefusal',
    regexp:
      /her first word must cover the centre square|her word must join the tiles on the board|her tiles must lie in one line|the bag holds too few tiles to exchange|it is not his turn|the game is over|he does not hold those tiles|her placement does not reach the target/,
    transformer: (text: string) => text,
  },
  {
    name: 'heartsSeat',
    regexp: /South|West|North|East/,
    transformer: (text: string) => heartsSeatByName(text),
  },
  {
    name: 'heartsDeal',
    regexp: new RegExp(HEARTS_DEALS.join('|')),
    transformer: (text: string) => HEARTS_DEALS.indexOf(text) + 1,
  },
  {
    name: 'heartsCard',
    regexp: new RegExp(`the ${CARD_RANK} of ${CARD_SUIT}`),
    transformer: (text: string) => {
      const [card = ''] = cardsNamed(text);
      return card;
    },
  },
  {
    name: 'heartsCards',
    regexp: new RegExp(`${CARD_GROUP}(?: and ${CARD_GROUP})*`),
    transformer: cardsNamed,
  },
];
