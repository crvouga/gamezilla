import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { preferencesGroup } from '@libs/game-menu-client-ts/game-preferences';
import { pongCues } from '@libs/pong-shared-ts/pong-cues';
import { pongGameShared } from '@libs/pong-shared-ts/pong-game';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { pongFrame } from './pong-frame';
import { pongLesson } from './pong-lesson';
import {
  courtNames,
  dragSensitivity,
  serveBanner,
} from './pong-preferences';

const PongBoard = deferredComponent(() => import('./pong-board'), 'PongBoard');

export const pongGameClient = defineGameClient({
  shared: pongGameShared,
  title: 'Pong',
  caption: 'Keep the rally alive with friends or bots',
  tile: 'court',
  subtitle: () => <Trans>Two paddles. One ball. Every return counts.</Trans>,
  lesson: pongLesson,
  settings: {
    caption: () => t`Controls and court`,
    rows: [
      {
        key: 'controls',
        title: () => t`Controls`,
        caption: () => t`How your paddle follows your finger or mouse`,
        opens: preferencesGroup([dragSensitivity]),
      },
      {
        key: 'court',
        title: () => t`Court`,
        caption: () => t`What the court shows while you play`,
        opens: preferencesGroup([serveBanner, courtNames]),
      },
    ],
  },
  presentation: {
    name: () => t`Pong`,
    goal: () => t`Get the ball past the other paddle. First to the score wins.`,
    canFlip: false,
    cues: pongCues,
    Board: PongBoard,
    sideLabel: (side) => (side === 'white' ? t`Left` : t`Right`),
    frame: pongFrame,
    endingDescription: (reason) =>
      reason === 'score target' ? t`The score target was reached.` : undefined,
    endingLabel: (reason) =>
      reason === 'score target' ? t`score target` : reason,
  },
});
