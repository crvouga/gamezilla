import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { heartsPreferences } from './hearts-preferences';

export const heartsSettings: GameSettings = {
  caption: () => <Trans>Cards, hand and confirmations</Trans>,
  rows: [
    {
      key: 'table',
      title: () => <Trans>Table</Trans>,
      caption: () => <Trans>What the cards and seats show</Trans>,
      opens: preferencesGroup([
        heartsPreferences.penaltyMarks,
        heartsPreferences.dealPoints,
      ]),
    },
    {
      key: 'hand',
      title: () => <Trans>Your hand</Trans>,
      caption: () => <Trans>How cards are ordered and played</Trans>,
      opens: preferencesGroup([
        heartsPreferences.playableFirst,
        heartsPreferences.confirmPlay,
      ]),
    },
  ],
};
