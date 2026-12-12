import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import type { PuzzleContentFrame } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { initialSokobanDefinition } from '@libs/sokoban-shared-ts/sokoban-board-edits';
import { sokobanCues } from '@libs/sokoban-shared-ts/sokoban-cues';
import { sokobanGameShared } from '@libs/sokoban-shared-ts/sokoban-game';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { sokobanLesson } from './sokoban-lesson';
import { sokobanSettings } from './sokoban-settings';

export const sokobanPuzzleFrame: PuzzleContentFrame = {
  stats: { moves: () => t`Moves`, pushes: () => t`Pushes` },
  turnStatus: () => null,
};

const RelayScreen = deferredComponent(
  () => import('./sokoban-relay-screen'),
  'RelayScreen'
);

const SokobanEditor = deferredComponent(
  () => import('./sokoban-editor'),
  'SokobanEditor'
);
const SokobanPlayer = deferredComponent(
  () => import('./sokoban-player'),
  'SokobanPlayer'
);
const SokobanPreview = deferredComponent(
  () => import('./sokoban-player'),
  'SokobanPreview'
);

export const sokobanGameClient = defineGameClient({
  shared: sokobanGameShared,
  title: 'Sokoban',
  caption: 'Push every crate onto a goal',
  tile: 'crates',
  subtitle: () => <Trans>Push every crate onto a goal, one at a time.</Trans>,
  lesson: sokobanLesson,
  cooperative: RelayScreen,
  quickActions: ['puzzle-packs'],
  settings: sokobanSettings,
  loadBoardAssets: () =>
    Promise.all([
      SokobanEditor.preload(),
      SokobanPlayer.preload(),
      SokobanPreview.preload(),
    ]),
  puzzleContent: {
    cues: sokobanCues,
    Player: SokobanPlayer,
    Preview: SokobanPreview,
    frame: sokobanPuzzleFrame,
    authoring: {
      Editor: SokobanEditor,
      initialDefinition: initialSokobanDefinition,
      readable: (definition) =>
        sokobanGameShared.puzzleContent.rules.validateDefinition(definition)
          .valid,
    },
  },
});
