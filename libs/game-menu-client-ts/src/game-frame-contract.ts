import type { PuzzleContentFrame } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import type {
  FrameBoardPaint,
  GameFrame,
  GameOptionGroup,
  GamePlayers,
} from '@pkgs/turn-game-shared-ts/game-frame';
import {
  FRAME_BOARD_PAINTS,
  FRAME_SEAT_LIMIT,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  GamePositionRules,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { GAME_SIDES, gameSides } from '@pkgs/turn-game-shared-ts/game-rules';

const isSeatCount = (count: unknown): count is number =>
  typeof count === 'number' &&
  Number.isInteger(count) &&
  count >= 1 &&
  count <= FRAME_SEAT_LIMIT;

type Modes = NonNullable<GamePlayers['modes']>;

function assertModeEntries(
  id: string,
  players: GamePlayers,
  modes: Modes
): void {
  for (const [count, mode] of Object.entries(modes)) {
    const seats = Number(count);
    if (!isSeatCount(seats) || seats < players.min || seats > players.max)
      throw new Error(
        `${id}: frame.players.modes names a mode for ${count} players, outside ${String(players.min)} to ${String(players.max)}`
      );
    if (typeof mode !== 'string' || mode === '')
      throw new Error(`${id}: frame.players.modes[${count}] names no game`);
  }
}

function assertModeGamesDistinct(id: string, modes: Modes): void {
  const named = Object.values(modes);
  if (new Set(named).size !== named.length)
    throw new Error(`${id}: frame.players.modes names one game twice`);
}

function assertOwnMode(id: string, players: GamePlayers, modes: Modes): void {
  const own = modes[players.default];
  if (own !== undefined && own !== id)
    throw new Error(
      `${id}: frame.players.modes names ${own} for its own count, ${String(players.default)} — name this game`
    );
}

function assertModesCovered(
  id: string,
  players: GamePlayers,
  modes: Modes
): void {
  for (let count = players.min; count <= players.max; count += 1)
    if (count !== players.default && modes[count] === undefined)
      throw new Error(
        `${id}: frame.players offers ${String(count)} players but names no mode for them — its rules seat ${String(players.default)}; name the mode registered for ${String(count)} in frame.players.modes`
      );
}

function assertModes(id: string, players: GamePlayers): void {
  const modes = players.modes ?? {};
  assertModeEntries(id, players, modes);
  assertModeGamesDistinct(id, modes);
  assertOwnMode(id, players, modes);
  assertModesCovered(id, players, modes);
}

function assertPlayers(id: string, players: GamePlayers, seated: number): void {
  const { min, max } = players;
  const fallback = players.default;
  if (![min, max, fallback].every(isSeatCount))
    throw new Error(
      `${id}: frame.players counts are whole numbers from 1 to ${String(FRAME_SEAT_LIMIT)}`
    );
  if (!(min <= fallback && fallback <= max))
    throw new Error(
      `${id}: frame.players needs min ≤ default ≤ max, not ${String(min)}, ${String(fallback)}, ${String(max)}`
    );
  if (max > GAME_SIDES.length)
    throw new Error(
      `${id}: frame.players.max is ${String(max)}, but a game seats at most ${String(GAME_SIDES.length)}`
    );
  if (fallback !== seated)
    throw new Error(
      `${id}: frame.players.default is ${String(fallback)}, but its rules seat ${String(seated)}`
    );
  assertModes(id, players);
}

type OptionEncoding = {
  readonly value: string | number;
  readonly encoded: string;
};

function optionEncodings(option: GameOptionGroup): readonly OptionEncoding[] {
  if (option.kind === 'choice')
    return option.options.map(({ value }) => ({
      value,
      encoded: option.encode(value),
    }));
  return [option.min, option.default, option.max].map((value) => ({
    value,
    encoded: option.encode(value),
  }));
}

function assertOptionShape(id: string, option: GameOptionGroup): void {
  const where = `${id}: frame option ${option.id}`;
  if (option.kind === 'count') {
    if (
      ![option.min, option.default, option.max].every(Number.isInteger) ||
      !(option.min <= option.default && option.default <= option.max)
    )
      throw new Error(`${where} needs whole numbers min ≤ default ≤ max`);
    return;
  }
  const values = option.options.map(({ value }) => value);
  if (values.length < 2 || new Set(values).size !== values.length)
    throw new Error(`${where} needs two or more distinct choices`);
  if (!values.includes(option.default))
    throw new Error(`${where}'s default is not one of its choices`);
}

function assertOptionRoundTrip(
  id: string,
  option: GameOptionGroup,
  rules: GamePositionRules
): void {
  const where = `${id}: frame option ${option.id}`;
  const configuration = rules.configuration;
  if (configuration === undefined)
    throw new Error(
      `${where} needs rules.configuration to apply it before play`
    );
  const initial = rules.initial();
  if (option.read(initial) !== option.default)
    throw new Error(`${where} does not read its default in a new game`);
  for (const { value, encoded } of optionEncodings(option)) {
    const configured = configuration.apply(initial, encoded);
    if (configured === null || option.read(configured) !== value)
      throw new Error(
        `${where}: its rules refuse or lose the value ${String(value)}`
      );
  }
}

function assertOptions(
  id: string,
  options: readonly GameOptionGroup[],
  rules: GamePositionRules
): void {
  const ids = options.map((option) => option.id);
  if (ids.some((option) => option === '') || new Set(ids).size !== ids.length)
    throw new Error(`${id}: frame options need distinct ids`);
  for (const option of options) {
    assertOptionShape(id, option);
    assertOptionRoundTrip(id, option, rules);
  }
}

function isBoardPaint(color: unknown): color is FrameBoardPaint {
  return FRAME_BOARD_PAINTS.some((paint) => paint === color);
}

type SeatLookFields = { readonly color: unknown; readonly mark: unknown };

function seatLookFields(look: unknown): SeatLookFields {
  if (typeof look !== 'object' || look === null)
    return { color: undefined, mark: undefined };
  return {
    color: 'color' in look ? look.color : undefined,
    mark: 'mark' in look ? look.mark : undefined,
  };
}

function assertSeatPaint(id: string, side: GameSide, color: unknown): void {
  if (color !== null && !isSeatCount(color) && !isBoardPaint(color))
    throw new Error(
      `${id}: the ${side} seat's color is player1 to player${String(FRAME_SEAT_LIMIT)} or a board paint (${FRAME_BOARD_PAINTS.join(', ')})`
    );
}

function seatLookKey(id: string, side: GameSide, look: unknown): string {
  const fields = seatLookFields(look);
  const color = fields.color ?? null;
  const mark = fields.mark ?? null;
  if (color === null && (typeof mark !== 'string' || mark.trim() === ''))
    throw new Error(`${id}: the ${side} seat has neither a color nor a mark`);
  assertSeatPaint(id, side, color);
  return JSON.stringify([color, mark]);
}

function assertLooks(
  id: string,
  look: (side: GameSide) => unknown,
  sides: readonly GameSide[]
): void {
  const keys = sides.map((side) => seatLookKey(id, side, look(side)));
  if (new Set(keys).size !== keys.length)
    throw new Error(`${id}: two seats share one look — give each its own`);
}

export function assertFrame(
  id: string,
  rules: GamePositionRules,
  frame: GameFrame<unknown> | undefined
): void {
  if (frame === undefined)
    throw new Error(
      `${id}: its presentation has no frame — the shared screens show every game in one frame`
    );
  const sides = gameSides(rules);
  assertPlayers(id, frame.players, sides.length);
  assertOptions(id, frame.options, rules);
  assertLooks(id, frame.seats.look, sides);
}

export function assertContentFrame(
  id: string,
  content: { readonly frame?: PuzzleContentFrame }
): void {
  const frame = content.frame;
  if (frame === undefined || typeof frame.turnStatus !== 'function')
    throw new Error(
      `${id}: puzzleContent.frame needs its turnStatus (null for none) and stats`
    );
  for (const [key, label] of Object.entries(frame.stats))
    if (typeof label !== 'function')
      throw new Error(`${id}: puzzleContent.frame.stats.${key} is not a label`);
  if (frame.controls !== undefined && typeof frame.controls !== 'function')
    throw new Error(`${id}: puzzleContent.frame.controls must be a component`);
}

type ModeClient = {
  readonly id: string;
  readonly family?: string;
  readonly presentation?: { readonly frame: GameFrame<unknown> };
};

export function assertGameModes(
  registry: string,
  clients: readonly ModeClient[]
): void {
  const byId = new Map(clients.map((client) => [client.id, client]));
  for (const client of clients) {
    const players = client.presentation?.frame.players;
    for (const [count, id] of Object.entries(players?.modes ?? {})) {
      const mode = byId.get(id);
      const where = `${registry}: ${client.id} names ${id} for ${count} players`;
      if (mode === undefined) throw new Error(`${where}, which is not listed`);
      if (mode.family !== client.family)
        throw new Error(`${where}, a game of another family`);
      const theirs = mode.presentation?.frame.players;
      if (String(theirs?.default) !== count)
        throw new Error(`${where}, which seats ${String(theirs?.default)}`);
      if (
        theirs?.min !== players?.min ||
        theirs?.max !== players?.max ||
        JSON.stringify(theirs?.modes) !== JSON.stringify(players?.modes)
      )
        throw new Error(`${where}, which offers other player counts`);
    }
  }
}
