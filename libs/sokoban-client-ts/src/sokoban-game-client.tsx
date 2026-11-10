import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { initialSokobanDefinition } from '@libs/sokoban-shared-ts/sokoban-board-edits';
import { decodeSokobanBoard } from '@libs/sokoban-shared-ts/sokoban-definition';
import { sokobanGameShared } from '@libs/sokoban-shared-ts/sokoban-game';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/solid/macro';
import { P } from '@pkgs/ui-root-client-ts/text';
import { SokobanEditor } from './sokoban-editor';
import { SokobanPlayer, SokobanPreview } from './sokoban-player';

export const sokobanGameClient = defineGameClient({
  shared: sokobanGameShared,
  title: 'Sokoban',
  caption: 'Push every crate onto a goal',
  tile: 'crates',
  subtitle: () => <Trans>Push every crate onto a goal, one at a time.</Trans>,
  instructions: () => (
    <P>
      <Trans>
        Move the worker up, down, left or right. Walk onto empty floor or push
        one crate a square further onto empty floor. Crates are never pulled,
        and two crates in a row do not move. Finish when every crate stands on a
        goal.
      </Trans>
    </P>
  ),
  puzzleContent: {
    Player: SokobanPlayer,
    Preview: SokobanPreview,
    frame: {
      stats: { moves: () => t`Moves`, pushes: () => t`Pushes` },
      turnStatus: () => null,
      // A board stops at its largest tiles; on one column it sits centred
      // rather than leaving a strip beside it.
      stageAlign: 'center',
    },
    authoring: {
      Editor: SokobanEditor,
      initialDefinition: initialSokobanDefinition,
      // A board that decodes previews as built, however incomplete.
      readable: (definition) => decodeSokobanBoard(definition).valid,
      // One still needing a worker, crates or goals cannot be playtested.
      playable: (definition) =>
        sokobanGameShared.puzzleContent.rules.validateDefinition(definition)
          .valid,
    },
  },
});
