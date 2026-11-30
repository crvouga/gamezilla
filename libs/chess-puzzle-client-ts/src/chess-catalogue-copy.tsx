import { lichessPuzzleSource } from '@libs/chess-puzzle-shared-ts/puzzle-records';
import type { CatalogueLoadCopy } from '@libs/game-puzzle-client-ts/catalogue-load-client';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';

/** Chess's catalogue file, the Lichess puzzle database, as the loader names it. */
export const chessCatalogueCopy: CatalogueLoadCopy = {
  title: () => <Trans>Load chess puzzles</Trans>,
  subtitle: () => (
    <Trans>
      Upload a missing Lichess file, then load its puzzles into this
      environment.
    </Trans>
  ),
  sourceName: lichessPuzzleSource.name,
  fileLabel: () => <Trans>Lichess puzzle database</Trans>,
  fileAccept: '.csv,.csv.zst,.zst,text/csv',
  fileHint: () => <Trans>Choose a .csv or .csv.zst file.</Trans>,
};
