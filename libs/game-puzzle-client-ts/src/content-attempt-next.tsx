import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  LayoutGridIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { nextPackAfter } from './content-packs';
import { PackPlayFailure, PackPlayFailureNotice } from './pack-play-failure';
import { useContentPlay } from './use-content-play';

export function useNextPuzzle(
  attempt: () => ContentAttempt,
  complete: () => boolean
) {
  const data = useContentLibraryState();
  return createMemo(() => {
    const id = attempt().pack_revision_id;
    if (id === null || !complete()) return null;
    const items =
      packProgress({
        content: data.content(),
        play: data.play(),
        packRevisionId: id,
      })?.items ?? [];
    const at = items.findIndex(
      (item) => item.revisionId === attempt().source_id
    );
    const after = [...items.slice(at + 1), ...items.slice(0, Math.max(at, 0))];
    return (
      after.find(
        (item) =>
          item.revisionId !== attempt().source_id && item.status !== 'completed'
      ) ?? null
    );
  });
}

export function usePackCompleted(
  attempt: () => ContentAttempt,
  complete: () => boolean
) {
  const data = useContentLibraryState();
  return createMemo(() => {
    const current = attempt();
    const id = current.pack_revision_id;
    if (id === null || current.mode === 'playtest' || !complete()) return false;
    const progress = packProgress({
      content: data.content(),
      play: data.play(),
      packRevisionId: id,
    });
    if (
      progress === null ||
      progress.items.length !== progress.total ||
      !progress.items.some((item) => item.revisionId === current.source_id)
    )
      return false;
    return progress.items.every(
      (item) =>
        item.revisionId === current.source_id || item.status === 'completed'
    );
  });
}

export function useNextPack(packRevisionId: () => string | null) {
  const game = useContentGame();
  const data = useContentLibraryState();
  return createMemo(() => {
    const id = packRevisionId();
    return id === null
      ? null
      : nextPackAfter({
          content: data.content(),
          play: data.play(),
          gameId: game.id,
          packRevisionId: id,
        });
  });
}

const NEXT_PUZZLE_SHORTCUTS = ['n'] as const;

/**
 * On the board of a solved pack puzzle, the one filled command: straight
 * onto the pack's next unfinished puzzle's board.
 */
export function ContentAttemptNextButton(props: {
  attempt: ContentAttempt;
  complete: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const player = useContentPlay();
  const next = useNextPuzzle(
    () => props.attempt,
    () => props.complete
  );
  return (
    <>
      <Show when={next()}>
        {(item) => (
          <Button
            title={t`Next puzzle`}
            icon={ArrowRightIcon}
            aria-label={t`Next puzzle: ${item().title}`}
            intent="primary"
            variant="solid"
            size="md"
            keyHint="N"
            shortcuts={NEXT_PUZZLE_SHORTCUTS}
            disabled={player.starting() !== null}
            onClick={() =>
              player.play(item().revisionId, props.attempt.pack_revision_id)
            }
            dataSet={{ testid: 'content-board-next-puzzle' }}
          />
        )}
      </Show>
      <PackPlayFailureNotice
        failure={player.failure()?.message ?? null}
        onRetry={player.retry}
      />
    </>
  );
}

function NextPackButton(): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  return (
    <Button
      title={t`Next pack`}
      icon={ArrowRightIcon}
      size="md"
      fullWidth
      keyHint="N"
      shortcuts={NEXT_PUZZLE_SHORTCUTS}
      onClick={() =>
        game.openPacks ? game.openPacks() : game.open({ kind: 'library' })
      }
      dataSet={{ testid: 'content-next-pack' }}
    />
  );
}

function PackOverviewButton(props: { attempt: ContentAttempt }): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  return (
    <Show when={props.attempt.pack_revision_id}>
      {(id) => (
        <Button
          title={t`Pack overview`}
          icon={LayoutGridIcon}
          dataSet={{ testid: 'content-return-pack' }}
          variant="outline"
          intent="neutral"
          size="md"
          fullWidth
          onClick={() =>
            game.open({
              kind: 'edition',
              revisionId: id(),
              packRevisionId: null,
            })
          }
        />
      )}
    </Show>
  );
}

function ReturnToBuilderButton(props: { documentId: string }): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  return (
    <Button
      title={t`Return to builder`}
      icon={ArrowLeftIcon}
      variant="outline"
      intent="neutral"
      size="md"
      fullWidth
      onClick={() =>
        game.open({ kind: 'builder', documentId: props.documentId })
      }
      dataSet={{ testid: 'content-return-builder' }}
    />
  );
}

/**
 * An attempt's way on, on its progress screen: a pack puzzle's next
 * puzzle (once this one is solved, the one filled command) or, with the
 * pack finished, the packs to choose the next from, and the pack's overview,
 * or a playtest's way back to its builder.
 */
export function ContentAttemptNext(props: {
  attempt: ContentAttempt;
  complete: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const player = useContentPlay();
  const next = useNextPuzzle(
    () => props.attempt,
    () => props.complete
  );
  const packCompleted = usePackCompleted(
    () => props.attempt,
    () => props.complete
  );
  return (
    <>
      <Show when={props.attempt.mode === 'playtest'}>
        <ReturnToBuilderButton documentId={props.attempt.puzzle_id} />
      </Show>
      <Show when={next()}>
        {(item) => (
          <Button
            title={t`Next puzzle: ${item().title}`}
            icon={ArrowRightIcon}
            size="md"
            fullWidth
            keyHint="N"
            shortcuts={NEXT_PUZZLE_SHORTCUTS}
            disabled={player.starting() !== null}
            onClick={() =>
              player.play(item().revisionId, props.attempt.pack_revision_id)
            }
            dataSet={{ testid: 'content-next-puzzle' }}
          />
        )}
      </Show>
      <PackPlayFailure
        failure={player.failure()?.message ?? null}
        onRetry={player.retry}
      />
      <Show when={packCompleted()}>
        <NextPackButton />
      </Show>
      <PackOverviewButton attempt={props.attempt} />
    </>
  );
}
