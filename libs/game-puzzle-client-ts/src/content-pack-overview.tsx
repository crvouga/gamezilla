import {
  type PackPuzzleProgress,
  packProgress,
} from '@libs/game-puzzle-shared-ts/pack-progress';
import {
  type ContentText,
  useContentText,
} from '@libs/moderation-client-ts/use-content-text';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { PuzzleGrid } from '@pkgs/game-board-ui-client-ts/puzzle-grid';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { ArrowRightIcon, PlayIcon } from '@pkgs/ui-root-client-ts/icons';
import { PuzzleArt, VictoryArt } from '@pkgs/ui-root-client-ts/illustration';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { useNextPack } from './content-attempt-next';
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
  items: readonly ShownPackPuzzle[];
  next: ShownPackPuzzle | null;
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

export type ContentNextPack = {
  readonly title: string;
  readonly onOpen: () => void;
};

export type ShownPackPuzzle = Omit<PackPuzzleProgress, 'title'> & {
  readonly title: string;
};

export type ContentPackProgress = Omit<
  NonNullable<ReturnType<typeof packProgress>>,
  'items' | 'next'
> & {
  readonly items: readonly ShownPackPuzzle[];
  readonly next: ShownPackPuzzle | null;
};

function shownProgress(
  progress: ReturnType<typeof packProgress>,
  text: ContentText
): ContentPackProgress | null {
  if (progress === null) return null;
  const shown = (item: PackPuzzleProgress): ShownPackPuzzle => ({
    ...item,
    title: text.title({ id: item.puzzleId, title: item.title }),
  });
  return {
    ...progress,
    items: progress.items.map(shown),
    next: progress.next === null ? null : shown(progress.next),
  };
}

function PackNextButton(props: {
  next: ShownPackPuzzle | null;
  onOpen: (revisionId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.next}>
      {(next) => (
        <Button
          icon={PlayIcon}
          size="lg"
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

function PackStanding(props: {
  pack: ContentPackProgress;
  nextPack: ContentNextPack | null;
  open: (revisionId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card dataSet={{ testid: 'content-pack-standing' }}>
      <StackHorizontal align="center" gap="md">
        <Show when={props.pack.complete}>
          <VictoryArt size="3xl" />
        </Show>
        <StackVertical grow gap="sm">
          <Show when={props.pack.complete}>
            <H2 size="subtitle">
              <Trans>Pack complete!</Trans>
            </H2>
          </Show>
          <P
            role="status"
            variant="caption"
            tone="secondary"
            dataSet={{ testid: 'content-pack-progress' }}
          >
            {t`${props.pack.completedCount} of ${props.pack.total} puzzles completed`}
          </P>
          <ProgressBar
            progress={props.pack.completedCount / Math.max(1, props.pack.total)}
            tone={props.pack.complete ? 'success' : 'tint'}
            accessibleLabel={t`Pack progress`}
          />
        </StackVertical>
      </StackHorizontal>
      <PackNextButton next={props.pack.next} onOpen={props.open} />
      <Show when={props.pack.complete ? props.nextPack : null}>
        {(next) => (
          <Button
            title={t`Next pack: ${next().title}`}
            icon={ArrowRightIcon}
            size="lg"
            fullWidth
            onClick={() => next().onOpen()}
            dataSet={{ testid: 'content-pack-next-pack' }}
          />
        )}
      </Show>
    </Card>
  );
}

function PackPlayFailure(props: {
  failure: string | null;
  onRetry: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <ToastStack>
      <Show when={props.failure}>
        {(failure) => (
          <ErrorState
            variant="compact"
            title={t`The puzzle was not started`}
            body={failure()}
            retry={{ onClick: () => props.onRetry() }}
            dataSet={{ testid: 'content-play-failed' }}
          />
        )}
      </Show>
    </ToastStack>
  );
}

function PackBody(props: {
  pack: ContentPackProgress;
  failure: string | null;
  nextPack: ContentNextPack | null;
  onRetry: () => void;
  open: (revisionId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="lg">
      <Show when={props.pack.total > 0}>
        <PackStanding
          pack={props.pack}
          nextPack={props.nextPack}
          open={props.open}
        />
      </Show>
      <Show when={props.pack.items.length < props.pack.total}>
        <Notice>
          <Trans>
            Some puzzles have not reached this device. Reconnect to load the
            rest. Your progress stays saved.
          </Trans>
        </Notice>
      </Show>
      <PackPlayFailure failure={props.failure} onRetry={props.onRetry} />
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

export type ContentPackOverviewViewProps = {
  /** The pack's progress; null when the pack has not reached this device. */
  readonly pack: ContentPackProgress | null;
  /** Its puzzles are still arriving: a spinner instead of a partial pack. */
  readonly loading: boolean;
  /** The next unfinished pack, offered once this one is finished. */
  readonly nextPack?: ContentNextPack | null | undefined;
  /** Why the last puzzle opened from here did not start, if it did not. */
  readonly failure: string | null;
  readonly onRetry: () => void;
  /** Starts or continues the puzzle `revisionId` inside this pack. */
  readonly onOpen: (revisionId: string) => void;
};

/**
 * A published pack's body, presentational: how many of its puzzles are
 * done, the next one to play (or, all done, the next pack), its puzzles as numbered tiles — or loading,
 * not-on-this-device, partly-arrived, empty and failed-to-start states.
 */
export function ContentPackOverviewView(
  props: ContentPackOverviewViewProps
): JSX.Element {
  return (
    <Show when={!props.loading} fallback={<LoadingState />}>
      <Show
        when={props.pack}
        fallback={
          <Notice tone="error">
            <Trans>
              This pack is not available on this device. Reconnect and open it
              again.
            </Trans>
          </Notice>
        }
      >
        {(pack) => (
          <PackBody
            pack={pack()}
            nextPack={props.nextPack ?? null}
            failure={props.failure}
            onRetry={props.onRetry}
            open={props.onOpen}
          />
        )}
      </Show>
    </Show>
  );
}

export function ContentPackOverview(props: {
  revisionId: string;
}): JSX.Element {
  const data = useContentLibraryState();
  const text = useContentText();
  const progress = createMemo(() =>
    shownProgress(
      packProgress({
        content: data.content(),
        play: data.play(),
        packRevisionId: props.revisionId,
      }),
      text
    )
  );
  const available = createMemo(() => {
    const pack = progress();
    return pack !== null && pack.items.length === pack.total;
  });
  const player = useContentPlay();
  const game = useContentGame();
  const following = useNextPack(() =>
    progress()?.complete === true ? props.revisionId : null
  );
  const nextPack = createMemo<ContentNextPack | null>(() => {
    const pack = following();
    return pack === null
      ? null
      : {
          title: text.title(pack),
          onOpen: () =>
            game.open({
              kind: 'edition',
              revisionId: pack.id,
              packRevisionId: null,
            }),
        };
  });
  return (
    <ContentPackOverviewView
      pack={progress()}
      nextPack={nextPack()}
      loading={!available() && data.isFetching()}
      failure={player.failure()?.message ?? null}
      onRetry={player.retry}
      onOpen={(revisionId) => player.play(revisionId, props.revisionId)}
    />
  );
}
