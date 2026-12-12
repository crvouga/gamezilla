import { connectFourGameShared } from '@libs/connect-four-shared-ts/connect-four-game';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { t } from '@lingui/core/macro';
import { connectFourLesson } from './connect-four-lesson';
import { connectFourSettings } from './connect-four-preferences';
import { connectFourPresentation } from './connect-four-presentation';

export const connectFourGameClient = defineGameClient({
  shared: connectFourGameShared,
  title: 'Connect Four',
  caption: 'Connect four discs, play friends or bots',
  tile: 'discs',
  subtitle: () => t`Drop a disc. Connect four. Plan your next turn.`,
  lesson: connectFourLesson,
  presentation: connectFourPresentation,
  quickActions: ['matchmaking'],
  settings: connectFourSettings,
});
