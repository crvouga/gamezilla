import { t } from '@lingui/core/macro';
import type { WordTileBoardCell } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';

function bonusText(cell: WordTileBoardCell): string {
  const description = {
    DL: t`2L doubles this letter.`,
    TL: t`3L triples this letter.`,
    DW: t`2W doubles the word.`,
    TW: t`3W triples the word.`,
    start: t`2W doubles the word.`,
  };
  const bonus =
    cell.square === null
      ? t`No bonus on this square.`
      : description[cell.square];
  const blank = cell.points === 0 ? t`Blank tiles score 0.` : '';
  return `${cell.id}: ${bonus}${blank === '' ? '' : ` ${blank}`}`;
}

/**
 * The last drafted tile's covered bonus, or the key to the squares, for a
 * reader who cannot see them: sighted players read the squares themselves.
 */
export function PuzzleBonusContext(props: {
  cell: WordTileBoardCell | undefined;
}) {
  return (
    <VisuallyHidden testId="word-tiles-puzzle-bonus">
      {props.cell === undefined
        ? t`2L/3L: double/triple letter. 2W/3W: double/triple word.`
        : bonusText(props.cell)}
    </VisuallyHidden>
  );
}
