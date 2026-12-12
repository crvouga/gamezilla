import { WORD_TILES_SEATS } from '@libs/word-tiles-shared-ts/word-tiles-ruleset';
import { t } from '@lingui/core/macro';
import type { WordTileBoardCell } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import {
  WordTileBlankContext,
  WordTileLetterChoices,
} from '@pkgs/game-board-ui-client-ts/word-tile-workbench';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { useWordTilesLook } from './word-tiles-look';
import type { WordTilesPreview } from './word-tiles-preview';

export const NO_BREAK_SPACE = '\u00a0';

export function seatName(seat: number): string {
  const side = WORD_TILES_SEATS[seat];
  return side === 'white'
    ? t`Amber`
    : side === 'black'
      ? t`Teal`
      : side === 'red'
        ? t`Violet`
        : t`Coral`;
}

/** The rack, status line and commands keep off a phone's edges; a wide table has its own. */
export function WordTilesInset(props: { children: JSX.Element }): JSX.Element {
  const mode = useLayoutMode();
  return (
    <StackVertical paddingX={mode() === 'compact' ? 'lg' : undefined}>
      {props.children}
    </StackVertical>
  );
}

/**
 * What the candidate would score, or why it cannot be played, on one short
 * status line that is there before the first tile: placing tiles or playing
 * the word never moves the board or the rack. A prompt with nothing tried
 * yet is only read out.
 */
export function WordTilesPreviewPanel(props: {
  preview: WordTilesPreview;
  testId: string;
}): JSX.Element {
  const prompt = (): boolean =>
    props.preview.kind === 'none' && props.preview.prompt === true;
  return (
    <StackVertical dataSet={{ testid: `${props.testId}-preview` }}>
      <P
        role="status"
        variant={
          props.preview.kind === 'score' && props.preview.playable
            ? 'bodyBold'
            : 'body'
        }
        align="center"
        dataSet={{ testid: `${props.testId}-status` }}
      >
        <Show when={prompt()} fallback={props.preview.message}>
          <VisuallyHidden>{props.preview.message}</VisuallyHidden>
          {NO_BREAK_SPACE}
        </Show>
      </P>
    </StackVertical>
  );
}

/** The letter a placed blank plays: chosen here, changeable until submitted. */
export function WordTilesBlankChooser(props: {
  testId: string;
  onChoose: (letter: string) => void;
  onCancel: () => void;
  cells: readonly WordTileBoardCell[];
  index: number;
  summary: string;
}): JSX.Element {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const look = useWordTilesLook();
  return (
    <ResponsiveSurface
      visible
      onClose={props.onCancel}
      presentation="modal"
      title={t`Choose the letter your blank plays`}
      label={t`Choose the letter your blank plays`}
      size="medium"
    >
      <StackVertical gap="sm">
        <WordTileBlankContext
          cells={props.cells}
          index={props.index}
          summary={props.summary}
          squareText={look.squareText()}
          testId={props.testId}
        />
        <WordTileLetterChoices
          label={t`Choose the letter your blank plays`}
          onLetter={props.onChoose}
        >
          <For each={letters}>
            {(letter) => (
              <Button
                title={letter}
                size="md"
                variant="outline"
                intent="neutral"
                dataSet={{ testid: `${props.testId}-blank-${letter}` }}
                onClick={() => props.onChoose(letter)}
              />
            )}
          </For>
        </WordTileLetterChoices>
        <Button
          title={t`Cancel blank placement`}
          intent="neutral"
          variant="outline"
          onClick={props.onCancel}
        />
      </StackVertical>
    </ResponsiveSurface>
  );
}
