import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import type { LightCyclesRiderCount } from '@libs/light-cycles-shared-ts/light-cycles-config';
import { lightCyclesCues } from '@libs/light-cycles-shared-ts/light-cycles-cues';
import {
  lightCyclesDuelShared,
  lightCyclesQuadShared,
  lightCyclesTrioShared,
} from '@libs/light-cycles-shared-ts/light-cycles-game';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { decodeLightCycles } from './light-cycles-decode';
import { lightCyclesFrame } from './light-cycles-frame';
import { lightCyclesLesson } from './light-cycles-lesson';
import { lightCyclesSettings } from './light-cycles-settings';
import { riderName } from './light-cycles-view';

const LightCyclesBoardView = deferredComponent(
  () => import('./light-cycles-board-view'),
  'LightCyclesBoardView'
);

function sharedLead(position: string): string | undefined {
  const state = decodeLightCycles(position);
  const result = state?.result;
  if (state === null || result?.winner !== 'draw') return undefined;
  return result.reason === 'round limit'
    ? t`All ${state.round} rounds were played, and the most round wins were shared.`
    : undefined;
}

const presentation = (name: () => string, riders: LightCyclesRiderCount) => ({
  name,
  ruleReminder: () => t`Even your own trail is a wall.`,
  goal: () =>
    t`Outlast the other riders. Avoid trails, barriers and solid edges. Marked gates lead to the opposite edge.`,
  canFlip: false,
  cues: lightCyclesCues,
  Board: LightCyclesBoardView,
  sideLabel: riderName,
  frame: lightCyclesFrame(riders),
  endingDescription: (reason: string) =>
    reason === 'target score'
      ? t`The target score was reached.`
      : reason === 'round limit'
        ? t`The 15th round was played; the rider with the most round wins takes the game.`
        : undefined,
  rulesDrawDescription: sharedLead,
  endingLabel: (reason: string) =>
    reason === 'target score'
      ? t`target score`
      : reason === 'round limit'
        ? t`round limit`
        : reason,
});

export const lightCyclesDuelClient = defineGameClient({
  shared: lightCyclesDuelShared,
  title: 'Light Cycles Duel',
  mode: { game: 'Light Cycles', name: 'Duel' },
  caption: 'Two riders, one arena of light trails',
  tile: 'trails',
  subtitle: () => <Trans>Outlast your rival on the grid.</Trans>,
  lesson: lightCyclesLesson(2),
  settings: lightCyclesSettings,
  presentation: presentation(() => t`Light Cycles Duel`, 2),
  quickActions: ['matchmaking'],
});

export const lightCyclesTrioClient = defineGameClient({
  shared: lightCyclesTrioShared,
  title: 'Light Cycles Trio',
  mode: { game: 'Light Cycles', name: 'Trio' },
  caption: 'Three riders, one arena of light trails',
  tile: 'trails',
  subtitle: () => <Trans>Be the last of three riders riding.</Trans>,
  lesson: lightCyclesLesson(3),
  settings: lightCyclesSettings,
  presentation: presentation(() => t`Light Cycles Trio`, 3),
});

export const lightCyclesQuadClient = defineGameClient({
  shared: lightCyclesQuadShared,
  title: 'Light Cycles Quad',
  mode: { game: 'Light Cycles', name: 'Quad' },
  caption: 'Four riders, one arena of light trails',
  tile: 'trails',
  subtitle: () => <Trans>Be the last of four riders riding.</Trans>,
  lesson: lightCyclesLesson(4),
  settings: lightCyclesSettings,
  presentation: presentation(() => t`Light Cycles Quad`, 4),
});
