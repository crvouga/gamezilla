import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import {
  holdToRepeat,
  largeBoardView,
  moveButtons,
  tapToStep,
} from './sokoban-preferences';

export const sokobanSettings: GameSettings = {
  caption: () => <Trans>Controls and board view</Trans>,
  rows: [
    {
      key: 'controls',
      title: () => <Trans>Controls</Trans>,
      caption: () => <Trans>Buttons, taps and holding</Trans>,
      opens: preferencesGroup([moveButtons, holdToRepeat, tapToStep]),
    },
    {
      key: 'board',
      title: () => <Trans>Board</Trans>,
      caption: () => <Trans>How large boards open</Trans>,
      opens: preferencesGroup([largeBoardView]),
    },
  ],
};
