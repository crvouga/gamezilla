import type { GameOptionFieldProps } from '@pkgs/game-ui-client-ts/game-option-field';
import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { createSignal } from 'solid-js';
import type {
  SpaceGame,
  SpacePerson,
  SpacePersonData,
} from '../../src/space-types';

export type SpaceExampleChessSide = 'White' | 'Black';

const SIDE_OF_ID: Readonly<Record<string, SpaceExampleChessSide>> = {
  bob: 'White',
  you: 'Black',
};

export function spaceExampleChessSide(
  person: SpacePerson
): SpaceExampleChessSide | undefined {
  return SIDE_OF_ID[person.id];
}

export function spaceExampleChessSideLook(
  side: SpaceExampleChessSide
): GameSeatLook {
  return { mark: side === 'White' ? '♔︎' : '♚︎' };
}

const CLOCK_MINUTES: Readonly<Record<string, number>> = {
  '5': 5,
  '10': 10,
  '30': 30,
};

export function spaceExampleChessSetup(): SpaceGame {
  const [mode, setMode] = createSignal('custom');
  const [clock, setClock] = createSignal('10');
  const minutes = (): number => CLOCK_MINUTES[clock()] ?? 10;
  const settings: readonly GameOptionFieldProps[] = [
    {
      kind: 'choice',
      label: 'Mode',
      options: [
        { value: 'custom', label: 'Game session' },
        { value: 'rated', label: 'Rated game' },
      ],
      get value() {
        return mode();
      },
      onChange: setMode,
      testId: 'space-chess-mode',
    },
    {
      kind: 'choice',
      label: 'Clock',
      options: [
        { value: '5', label: '5 min each' },
        { value: '10', label: '10 min each' },
        { value: '30', label: '30 min each' },
      ],
      get value() {
        return clock();
      },
      onChange: setClock,
      testId: 'space-chess-clock',
    },
  ];
  const personData = (person: SpacePerson): SpacePersonData | undefined => {
    const side = spaceExampleChessSide(person);
    if (side === undefined) {
      return undefined;
    }
    return {
      swatch: spaceExampleChessSideLook(side),
      value: `${minutes()}:00`,
      description: `playing ${side}, ${minutes()} minutes on the clock`,
    };
  };
  return {
    key: 'chess',
    name: 'Chess',
    motif: 'checkered',
    tagline: 'Two players, one board',
    players: { counts: [2], bots: false },
    setup: { settings, personData },
  };
}
