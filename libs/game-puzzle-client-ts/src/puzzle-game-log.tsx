import type { PuzzleGameLogEntry } from '@libs/game-puzzle-shared-ts/stats';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { HistoryArt } from '@pkgs/ui-root-client-ts/illustration';
import { InlineVirtualList } from '@pkgs/ui-root-client-ts/inline-virtual-list';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleGameLogRow } from './puzzle-game-log-row';

export type PuzzleGameLogProps = {
  entries: readonly PuzzleGameLogEntry[];
  onSelectEntry: (entry: PuzzleGameLogEntry) => void;
};

const ROW_ESTIMATE = 60;

/**
 * Every puzzle the player has played, newest first, as one panel of rows.
 * The log runs to thousands of plays, so only rows near the viewport are
 * drawn.
 */
export function PuzzleGameLog(props: PuzzleGameLogProps): JSX.Element {
  return (
    <Show
      when={props.entries.length > 0}
      fallback={
        <EmptyState
          variant="compact"
          icon={HistoryArt}
          title={<Trans>No puzzles played yet.</Trans>}
          body={<Trans>Solve a puzzle and it shows up here.</Trans>}
          dataSet={{ testid: 'chess-game-log-empty' }}
        />
      }
    >
      <InlineVirtualList
        items={props.entries}
        keyExtractor={(entry) => `${entry.at}:${entry.puzzleId}`}
        estimateSize={ROW_ESTIMATE}
        panel
        renderItem={(entry) => (
          <PuzzleGameLogRow
            entry={entry}
            onClick={() => props.onSelectEntry(entry)}
          />
        )}
      />
    </Show>
  );
}
