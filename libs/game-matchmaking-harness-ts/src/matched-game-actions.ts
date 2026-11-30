import {
  givenMultiplayerClock,
  givenMultiplayerPosition,
} from './matched-game-fixtures';
import { closeMultiplayerApp, reopenMultiplayerApp } from './multiplayer-app';
import { joinMultiplayerSpace } from './multiplayer-board';
import { sendMultiplayerCommand } from './multiplayer-commands';
import {
  refreshMultiplayerConnection,
  setMultiplayerConnection,
} from './multiplayer-connection';
import {
  controlledMultiplayerCommand,
  receiveMultiplayerMatch,
} from './multiplayer-events';
import {
  awaitGameMatch,
  givenMultiplayerRating,
  givenOpponentSearch,
  pairGameOpponents,
} from './multiplayer-fixtures';
import {
  givenOpenedTurnNotice,
  openMultiplayerNotice,
} from './multiplayer-notices';
import { passMultiplayerDays, passMultiplayerTime } from './multiplayer-time';

export const MATCHED_GAME_HARNESS_ACTIONS = [
  refreshMultiplayerConnection,
  setMultiplayerConnection,
  joinMultiplayerSpace,
  givenOpponentSearch,
  pairGameOpponents,
  awaitGameMatch,
  sendMultiplayerCommand,
  givenMultiplayerPosition,
  givenMultiplayerClock,
  givenMultiplayerRating,
  passMultiplayerTime,
  passMultiplayerDays,
  closeMultiplayerApp,
  reopenMultiplayerApp,
  openMultiplayerNotice,
  givenOpenedTurnNotice,
  controlledMultiplayerCommand,
  receiveMultiplayerMatch,
];
