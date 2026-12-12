import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { pongCues } from '@libs/pong-shared-ts/pong-cues';
import { pongGameShared } from '@libs/pong-shared-ts/pong-game';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { pongFrame } from './pong-frame';
import { pongLesson } from './pong-lesson';
import { pongSettings } from './pong-settings';

const PongBoard = deferredComponent(() => import('./pong-board'), 'PongBoard');

export const pongGameClient = defineGameClient({
  shared: pongGameShared,
  title: 'Pong',
  caption: 'Keep the rally alive with friends or bots',
  tile: 'court',
  subtitle: () => <Trans>Two paddles. One ball. Every return counts.</Trans>,
  lesson: pongLesson,
  settings: pongSettings,
  presentation: {
    name: () => t`Pong`,
    ruleReminder: () => t`Each ball that gets past a paddle scores a point.`,
    goal: () => t`Get the ball past the other paddle to score.`,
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
