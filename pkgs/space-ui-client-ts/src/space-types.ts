import type { GameOptionFieldProps } from '@pkgs/game-ui-client-ts/game-option-field';
import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import type { AvatarSeatColor } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';

/**
 * What the viewer may do in the space. The product decides each one through
 * its permission system; the templates only read them.
 */
export type SpaceViewerCan = {
  /** Choose the game the space plays. */
  readonly chooseGame: boolean;
  /** Set up, start and fill seats of the game being set up. */
  readonly setUpGame: boolean;
  /** Manage who is in the space. */
  readonly managePeople: boolean;
};

export type SpaceActivityTone = 'arrival' | 'departure' | 'game' | 'ending';

export type SpaceActivityPill = {
  readonly id: string;
  readonly text: string;
  readonly tone: SpaceActivityTone;
};

export type SpacePhase = 'choosing' | 'settingUp' | 'inGame';

export type SpacePersonStatus =
  | 'choosing'
  | 'watching'
  | 'settingUp'
  | 'notReady'
  | 'ready'
  | 'turn'
  | 'away';

export type SpacePersonKind = 'person' | 'bot' | 'openSeat' | 'remote';

export type SpacePersonData = {
  swatch?: GameSeatLook | undefined;
  value?: string | undefined;
  description?: string | undefined;
};

export type SpacePerson = {
  id: string;
  kind: SpacePersonKind;
  name: string;
  you?: boolean | undefined;
  host?: boolean | undefined;
  status?: SpacePersonStatus | undefined;
  muted?: boolean | undefined;
  initials?: string | undefined;
  tintKey?: string | undefined;
  uri?: string | undefined;
  svg?: string | undefined;
  testId?: string | undefined;
};

export type SpaceGameAction = {
  id: string;
  label: string;
  emphasis?: 'primary' | undefined;
  tone?: 'default' | 'destructive' | undefined;
  disabled?: boolean | undefined;
  onPress: () => void;
  testId?: string | undefined;
};

export type SpaceGameResult = {
  status: string;
  detail?: string | undefined;
  actions: readonly SpaceGameAction[];
};

export type SpaceInGameAside = {
  label: string;
  content: () => JSX.Element;
  testId?: string | undefined;
};

export type SpaceGamePlayers = {
  counts: readonly number[];
  bots: boolean;
};

export type SpaceGameSeat = {
  color?: AvatarSeatColor | undefined;
  turn?: boolean | undefined;
  data?: SpacePersonData | undefined;
};

export type SpaceGameSetup = {
  settings: readonly GameOptionFieldProps[];
  personData?:
    | ((person: SpacePerson) => SpacePersonData | undefined)
    | undefined;
};

export type SpaceGamePlay = {
  status: string;
  detail?: string | undefined;
  board: JSX.Element;
  actions: readonly SpaceGameAction[];
  waiting?: string | undefined;
  seat?: ((person: SpacePerson) => SpaceGameSeat | undefined) | undefined;
  personActions?:
    | ((person: SpacePerson, can: SpaceViewerCan) => readonly SpaceGameAction[])
    | undefined;
};

export type SpaceGame = {
  key: string;
  name: string;
  motif: GameTileMotif;
  tagline: string;
  players: SpaceGamePlayers;
  setup: SpaceGameSetup;
  play?: SpaceGamePlay | undefined;
};
