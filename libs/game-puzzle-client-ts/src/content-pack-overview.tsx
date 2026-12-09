import {
  type PackPuzzleProgress,
  packProgress,
} from '@libs/game-puzzle-shared-ts/pack-progress';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { PuzzleGrid } from '@pkgs/game-board-ui-client-ts/puzzle-grid';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { PuzzleArt } from '@pkgs/ui-root-client-ts/illustration';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { useContentPlay } from './use-content-play';

function useStatusWord(): (value: PackPuzzleProgress['status']) => string {
  const { t } = useLingui();
  return (value) =>
    value === 'completed'
      ? t`Completed`
      : value === 'in-progress'
        ? t`In progress`
        : t`Unplayed`;
}

/**
 * The pack's puzzles as numbered tiles in its order: a check on each solved
 * one, the next puzzle to play filled. A tile puts the person straight on
 * that puzzle's board; a listener hears its place, name and where it stands.
 */
export function PackPuzzleGrid(props: {
  items: readonly PackPuzzleProgress[];
  next: PackPuzzleProgress | null;
  onOpen: (revisionId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  const status = useStatusWord();
  return (
    <PuzzleGrid
      label={t`Puzzles in this pack`}
      dataSet={{ testid: 'content-pack-puzzles' }}
      tiles={props.items.map((item, index) => ({
        key: item.revisionId,
        number: index + 1,
        label: t`${index + 1}. ${item.title}, ${status(item.status)}`,
        state:
          item.status === 'completed'
            ? 'solved'
            : item.revisionId === props.next?.revisionId
              ? 'current'
              : 'open',
        onPress: () => props.onOpen(item.revisionId),
        dataSet: { testid: `content-pack-puzzle-${item.revisionId}` },
      }))}
    />
  );
}

type PackView = NonNullable<ReturnType<typeof packProgress>>;
type PackPlayer = ReturnType<typeof useContentPlay>;

function PackNextButton(props: {
  next: PackPuzzleProgress | null;
  onOpen: (revisionId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.next}>
      {(next) => (
        <Button
          title={
            next().status === 'unplayed'
              ? t`Play ${next().title}`
              : t`Continue ${next().title}`
          }
          fullWidth
          onClick={() => props.onOpen(next().revisionId)}
          dataSet={{ testid: 'content-pack-next' }}
        />
      )}
    </Show>
  );
}

function PackPlayFailure(props: { player: PackPlayer }): JSX.Element {
  const { t } = useLingui();
  return (
    <ToastStack>
      <Show when={props.player.failure()}>
        {(failure) => (
          <ErrorState
            variant="compact"
            title={t`The puzzle was not started`}
            body={failure().message}
            retry={{ onClick: props.player.retry }}
            dataSet={{ testid: 'content-play-failed' }}
          />
        )}
      </Show>
    </ToastStack>
  );
}

function PackBody(props: {
  pack: PackView;
  player: PackPlayer;
  open: (revisionId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="lg">
      <P
        role="status"
        variant="caption"
        tone="secondary"
        dataSet={{ testid: 'content-pack-progress' }}
      >
        {t`${props.pack.completedCount} of ${props.pack.total} puzzles completed`}
      </P>
      <PackNextButton next={props.pack.next} onOpen={props.open} />
      <Show when={props.pack.items.length < props.pack.total}>
        <Notice>
          <Trans>
            Some puzzles have not reached this device. Reconnect to load the
            rest. Your progress stays saved.
          </Trans>
        </Notice>
      </Show>
      <PackPlayFailure player={props.player} />
      <Show
        when={props.pack.total > 0}
        fallback={
          <EmptyState
            icon={PuzzleArt}
            variant="compact"
            title={t`This pack has no puzzles yet`}
            body={t`Its author has not added a puzzle. Go back and choose another pack.`}
            dataSet={{ testid: 'content-pack-empty' }}
          />
        }
      >
        <PackPuzzleGrid
          items={props.pack.items}
          next={props.pack.next}
          onOpen={props.open}
        />
      </Show>
    </StackVertical>
  );
}

export function ContentPackOverview(props: {
  revisionId: string;
}): JSX.Element {
  const data = useContentLibraryState();
  const progress = createMemo(() =>
    packProgress({
      content: data.content(),
      play: data.play(),
      packRevisionId: props.revisionId,
    })
  );
  const available = createMemo(() => {
    const pack = progress();
    return pack !== null && pack.items.length === pack.total;
  });
  const player = useContentPlay();
  const open = (revisionId: string): void =>
    player.play(revisionId, props.revisionId);
  return (
    <Show when={available() || !data.isFetching()} fallback={<LoadingState />}>
      <Show
        when={progress()}
        fallback={
          <Notice tone="error">
            <Trans>
              This pack is not available on this device. Reconnect and open it
              again.
            </Trans>
          </Notice>
        }
      >
        {(pack) => <PackBody pack={pack()} player={player} open={open} />}
      </Show>
    </Show>
  );
}
