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
    const items =
      packProgress({
        content: data.content(),
        play: data.play(),
        packRevisionId: id,
      })?.items ?? [];
    if (items.length === 0) return false;
    return items.every(
      (item) =>
        item.revisionId === current.source_id || item.status === 'completed'
    );
  });
}

/** The pack to play after `packRevisionId`, or null when all are done. */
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
  );
}

/**
 * The way on from a finished pack: the next unfinished pack's own screen,
 * or the list of packs once every one is done.
 */
export function ContentNextPackButton(props: {
  attempt: ContentAttempt;
  fullWidth?: boolean | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  const pack = useNextPack(() => props.attempt.pack_revision_id);
  return (
    <Button
      title={pack() === null ? t`All packs` : t`Next pack`}
      icon={ArrowRightIcon}
      aria-label={
        pack() === null ? undefined : t`Next pack: ${pack()?.title ?? ''}`
      }
      size="md"
      fullWidth={props.fullWidth}
      keyHint="N"
      shortcuts={NEXT_PUZZLE_SHORTCUTS}
      onClick={() => {
        const next = pack();
        game.open(
          next === null
            ? { kind: 'library' }
            : { kind: 'edition', revisionId: next.id, packRevisionId: null }
        );
      }}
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

/**
 * An attempt's way on, on its progress screen: a pack puzzle's next
 * puzzle (once this one is solved, the one filled command) or, with the
 * pack finished, the next pack, and the pack's overview, or a playtest's way back to its builder.
 */
export function ContentAttemptNext(props: {
  attempt: ContentAttempt;
  complete: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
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
        <Button
          title={t`Return to builder`}
          icon={ArrowLeftIcon}
          variant="outline"
          intent="neutral"
          size="md"
          fullWidth
          onClick={() =>
            game.open({
              kind: 'builder',
              documentId: props.attempt.puzzle_id,
            })
          }
          dataSet={{ testid: 'content-return-builder' }}
        />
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
            onClick={() =>
              player.play(item().revisionId, props.attempt.pack_revision_id)
            }
            dataSet={{ testid: 'content-next-puzzle' }}
          />
        )}
      </Show>
      <Show when={packCompleted()}>
        <ContentNextPackButton attempt={props.attempt} fullWidth />
      </Show>
      <PackOverviewButton attempt={props.attempt} />
    </>
  );
}
