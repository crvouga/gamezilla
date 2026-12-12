import type { Relay } from '@libs/word-tiles-shared-ts/word-tiles-relay';
import { t } from '@lingui/core/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { For, Show } from 'solid-js';
import type { LexiconState } from './use-word-tiles-lexicon';
import { scoreLine } from './word-tiles-preview';
import { PuzzleLexiconNotice } from './word-tiles-puzzle-status';

type RelayProps = {
  run: Relay | null;
  disabled: boolean;
  target: number;
  lexicon: LexiconState;
  onRetryLexicon: () => void;
  onReturnToLibrary: () => void;
  onUndo: () => void;
};

function heading(run: Relay, target: number) {
  if (!run.finished)
    return t`Rack ${run.moves.length + 1} of 3 · ${run.total} / ${target} pts`;
  return run.total >= target
    ? t`Relay solved · ${run.total} / ${target} pts`
    : t`${run.total} / ${target} pts · ${target - run.total} short`;
}

function RelayDetails(props: { run: Relay }) {
  const next = () =>
    props.run.racks.slice(props.run.moves.length + 1).join(' · ');
  return (
    <Show
      when={props.run.finished}
      fallback={
        <StackVertical gap="none">
          <P variant="caption">
            {next()
              ? t`Up next · ${next()}`
              : t`Last rack · Make every point count`}
          </P>
          <P variant="caption" tone="secondary">
            {props.run.moves
              .map(
                (m) =>
                  `${m.score.words.map((w) => w.word).join(' + ')} +${m.score.total}`
              )
              .join(' · ') || t`Play once per rack. Words stay on the board.`}
          </P>
        </StackVertical>
      }
    >
      <For each={props.run.moves}>
        {(move, index) => (
          <P variant="caption">
            {props.run.racks[index()]} · {scoreLine(move.score)}
          </P>
        )}
      </For>
    </Show>
  );
}

export function RelayStatus(props: RelayProps) {
  return (
    <Show
      when={props.run}
      fallback={
        <Show
          when={props.lexicon.status === 'ready'}
          fallback={
            <PuzzleLexiconNotice
              hidden={false}
              lexicon={props.lexicon}
              onRetryLexicon={props.onRetryLexicon}
            />
          }
        >
          <P role="alert">{t`This relay cannot be read. Restart the puzzle.`}</P>
        </Show>
      }
    >
      {(run) => (
        <StackHorizontal gap="sm" align="center">
          <StackVertical grow gap="none">
            <P
              role="status"
              variant="bodyBold"
              dataSet={{ testid: 'relay-score' }}
            >
              {heading(run(), props.target)}
            </P>
            <RelayDetails run={run()} />
          </StackVertical>
          <Show
            when={run().finished && run().total >= props.target}
            fallback={
              <Show when={run().moves.length > 0}>
                <Button
                  title={t`Undo play`}
                  intent="neutral"
                  variant="outline"
                  disabled={props.disabled}
                  onClick={props.onUndo}
                />
              </Show>
            }
          >
            <Button title={t`Library`} onClick={props.onReturnToLibrary} />
          </Show>
        </StackHorizontal>
      )}
    </Show>
  );
}
