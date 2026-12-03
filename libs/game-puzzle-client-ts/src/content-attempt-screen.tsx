import {
  projectAttemptHistory,
  projectAttemptPosition,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type { ContentBody } from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { dynamic, type JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { ContentAttemptControls } from './content-attempt-controls';
import {
  ContentAttemptNext,
  ContentAttemptNextButton,
  useNextPuzzle,
} from './content-attempt-next';
import {
  ContentAttemptReplay,
  ContentAttemptRestartConfirm,
  useContentAttemptRestart,
} from './content-attempt-restart';
import { contentAttemptStatus } from './content-attempt-status';
import { isTransientConnectionError } from './content-sync-error';
import {
  type ContentGame,
  useContentGame,
  useContentPlace,
} from './content-game-context';
import {
  ContentKeptPositions,
  ContentPositionConfirm,
  useContentPositionChoice,
} from './content-kept-positions';
import { useContentLibraryState } from './content-library-context';
import { contentPlaceOf } from './content-places';
import {
  type AttemptFigure,
  type ContentAttemptPack,
  type ContentAttemptStatus,
  type ContentAttemptSummary,
  PuzzlePackStageScreenView,
} from './puzzle-pack-stage-screen-view';
import { puzzlePlayContext } from './puzzle-play-context';
import { useContentAttemptChange } from './use-content-attempt-change';
import {
  createPlayedAction,
  useContentAttemptCues,
} from './use-content-attempt-cues';
import { useDeniedView } from './use-denied-view';

function summaryOf(
  attempt: Pick<ContentAttempt, 'id' | 'source_id' | 'pack_revision_id'>,
  source: ContentBody | undefined
): ContentAttemptSummary {
  return {
    id: attempt.id,
    sourceId: attempt.source_id,
    packRevisionId: attempt.pack_revision_id,
    title: source?.title ?? '',
    difficulty: source?.difficulty ?? '',
    description: source?.description ?? '',
  };
}

function packPlace(
  attempt: Pick<ContentAttempt, 'source_id' | 'pack_revision_id'>,
  data: ReturnType<typeof useContentLibraryState>
): ContentAttemptPack | null {
  const id = attempt.pack_revision_id;
  if (id === null) return null;
  const pack = data.content().revisions.find((entry) => entry.id === id);
  const progress = packProgress({
    content: data.content(),
    play: data.play(),
    packRevisionId: id,
  });
  const index =
    progress?.items.findIndex(
      (item) => item.revisionId === attempt.source_id
    ) ?? -1;
  if (pack === undefined || progress === null || index < 0) return null;
  return { title: pack.title, position: index + 1, total: progress.total };
}

function readable(game: ContentGame, source: ContentBody): boolean {
  return game.content.rules.validateDefinition(source.definition).valid;
}

function attemptFigures(
  game: ContentGame,
  definition: string,
  state: string | undefined
): AttemptFigure[] {
  if (state === undefined) return [];
  const values = game.content.statistics?.(definition, state) ?? {};
  return Object.entries(game.client.frame.stats).flatMap(([key, label]) => {
    const value = values[key];
    return value === undefined
      ? []
      : [{ key, label: label(), value: String(value) }];
  });
}

function savedCompletion(
  data: ReturnType<typeof useContentLibraryState>,
  attempt: ContentAttempt
): boolean {
  return data
    .play()
    .completions.some(
      (completion) => completion.puzzle_revision_id === attempt.source_id
    );
}

function useAttemptStanding(props: {
  attempt: ContentAttempt;
  source: ContentBody;
}) {
  const game = useContentGame();
  const data = useContentLibraryState();
  const writer = useContentAttemptChange(
    () => props.attempt,
    () => props.source.definition
  );
  const rulesChanged = () =>
    props.attempt.rules_version !== game.content.rulesVersion;
  const unreadable = createMemo(() => !readable(game, props.source));
  const shown = createMemo<{
    readonly attemptId: string;
    readonly standing: ReturnType<typeof projectAttemptPosition>;
    readonly read: boolean;
  }>((previous) => {
    const attemptId = props.attempt.id;
    const expected = writer.expected();
    if (expected !== null)
      return {
        attemptId,
        read: true,
        standing: projectAttemptHistory({
          history: expected,
          definition: props.source.definition,
          game: game.content,
        }),
      };
    const saved = data
      .play()
      .positions.find(
        (entry) => entry.id === props.attempt.current_position_id
      );
    if (saved === undefined)
      return previous?.attemptId === attemptId
        ? previous
        : { attemptId, read: false, standing: null };
    return {
      attemptId,
      read: true,
      standing: projectAttemptPosition({
        position: saved,
        definition: props.source.definition,
        game: game.content,
      }),
    };
  });
  const progress = () => shown().standing;
  const read = () => shown().read;
  const figures = createMemo(() =>
    attemptFigures(game, props.source.definition, progress()?.state)
  );
  const next = useNextPuzzle(
    () => props.attempt,
    () => progress()?.complete ?? false
  );
  return { writer, rulesChanged, unreadable, progress, read, figures, next };
}

function useAttemptPlay(
  props: { attempt: ContentAttempt; source: ContentBody },
  standing: Pick<
    ReturnType<typeof useAttemptStanding>,
    'writer' | 'read' | 'progress'
  >
): (action: string) => void {
  const game = useContentGame();
  const played = createPlayedAction();
  useContentAttemptCues({
    shown: () => ({
      attemptId: props.attempt.id,
      definition: props.source.definition,
      read: standing.read(),
      state: standing.progress()?.state,
      complete: standing.progress()?.complete ?? false,
    }),
    played,
    cues: game.client.cues,
  });
  return (action) => {
    played.note(action);
    standing.writer.execute({ kind: 'play', action });
  };
}

function AttemptSupport(props: {
  attempt: ContentAttempt;
  source: ContentBody;
  state: string | undefined;
  disabled: boolean;
  onAction: (action: string) => void;
}): JSX.Element {
  const game = useContentGame();
  const Support = dynamic(() => game.client.Support);
  return (
    <Show when={props.state}>
      {(state) => (
        <Support
          definition={props.source.definition}
          state={state()}
          disabled={props.disabled}
          onAction={props.onAction}
          context={puzzlePlayContext(props.attempt)}
        />
      )}
    </Show>
  );
}

function AttemptConfirms(props: {
  restart: ReturnType<typeof useContentAttemptRestart>;
  position: ReturnType<typeof useContentPositionChoice>;
}): JSX.Element {
  return (
    <>
      <ContentAttemptRestartConfirm tools={props.restart} />
      <ContentPositionConfirm choice={props.position} />
    </>
  );
}

function AttemptPlayer(props: {
  attempt: ContentAttempt;
  source: ContentBody;
  state: string | undefined;
  disabled: boolean;
  onAction: (action: string) => void;
}): JSX.Element {
  const game = useContentGame();
  const Player = dynamic(() => game.client.Player);
  return (
    <Show when={props.state}>
      {(state) => (
        <Player
          definition={props.source.definition}
          state={state()}
          disabled={props.disabled}
          onAction={props.onAction}
          context={puzzlePlayContext(props.attempt)}
        />
      )}
    </Show>
  );
}

function AttemptBody(props: {
  attempt: ContentAttempt;
  source: ContentBody;
}): JSX.Element {
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const restart = useContentAttemptRestart(() => props.attempt);
  const position = useContentPositionChoice(() => props.attempt);
  const { writer, rulesChanged, unreadable, progress, read, figures, next } =
    useAttemptStanding(props);
  const play = useAttemptPlay(props, { writer, read, progress });
  return (
    <PuzzlePackStageScreenView
      status="ready"
      place={contentPlaceOf('attempt', nav.place())}
      onOpen={nav.open}
      figures={figures()}
      figuresPlacement={game.client.frame.figuresPlacement}
      attempt={summaryOf(props.attempt, props.source)}
      pack={packPlace(props.attempt, data)}
      playtest={props.attempt.mode === 'playtest'}
      saving={writer.pending()}
      changeError={writer.error()}
      complete={progress()?.complete ?? false}
      solvedBefore={savedCompletion(data, props.attempt)}
      rulesChanged={rulesChanged()}
      unopenable={read() && progress() === null}
      unreadable={unreadable()}
      player={
        <AttemptPlayer
          attempt={props.attempt}
          source={props.source}
          state={progress()?.state}
          disabled={rulesChanged()}
          onAction={play}
        />
      }
      support={
        <AttemptSupport
          attempt={props.attempt}
          source={props.source}
          state={progress()?.state}
          disabled={rulesChanged()}
          onAction={play}
        />
      }
      wayOn={
        <ContentAttemptNext
          attempt={props.attempt}
          complete={progress()?.complete ?? false}
        />
      }
      next={
        next() === null ? undefined : (
          <ContentAttemptNextButton attempt={props.attempt} complete />
        )
      }
      replay={<ContentAttemptReplay tools={restart} />}
      controls={
        <ContentAttemptControls
          writer={writer}
          restart={restart}
          progress={rulesChanged() ? null : progress()}
          unreadable={unreadable()}
        />
      }
      keptPositions={
        <ContentKeptPositions
          attempt={props.attempt}
          disabled={writer.pending()}
          onSelect={position.select}
        />
      }
      confirms={<AttemptConfirms restart={restart} position={position} />}
      onRetryChange={writer.retry}
      onReturnToLibrary={() => game.open({ kind: 'library' })}
    />
  );
}

/** `PuzzlePackStageScreenView` wired to the attempt library and permissions. */
export function ContentAttemptScreen(props: {
  attemptId: string;
}): JSX.Element {
  const engine = useSyncEngine();
  const game = useContentGame();
  const nav = useContentPlace();
  const data = useContentLibraryState();
  const attempt = createMemo(() =>
    data.play().attempts.find((entry) => entry.id === props.attemptId)
  );
  const source = createMemo(() => {
    const current = attempt();
    return current?.mode === 'playtest'
      ? data.content().drafts.find((entry) => entry.id === current.source_id)
      : data
          .content()
          .revisions.find((entry) => entry.id === current?.source_id);
  });
  const decision = useDecision(PERMISSION.puzzlesEditAttempt, () => ({
    puzzlePlayerId: attempt()?.owner_id ?? '',
  }));
  const denial = useDeniedView({
    get decision() {
      return attempt() === undefined ? null : decision();
    },
  });
  const bodyInput = createMemo(() => {
    const current = attempt();
    const played = source();
    if (denial() !== undefined) return null;
    return current === undefined || played === undefined
      ? null
      : { attempt: current, source: played };
  });
  const status = (): ContentAttemptStatus =>
    contentAttemptStatus({
      attemptOnDevice: attempt() !== undefined,
      sourceOnDevice: source() !== undefined,
      fetching: data.isFetching(),
      online: engine.status().online,
      connectionInterrupted: isTransientConnectionError(
        engine.status().lastError
      ),
    });
  return (
    <Show
      when={bodyInput()}
      fallback={
        <PuzzlePackStageScreenView
          status={status()}
          denial={denial()}
          place={contentPlaceOf('attempt', nav.place())}
          onOpen={nav.open}
          attempt={summaryOf(
            attempt() ?? {
              id: props.attemptId,
              source_id: '',
              pack_revision_id: null,
            },
            undefined
          )}
          playtest={attempt()?.mode === 'playtest'}
          saving={false}
          changeError={null}
          complete={false}
          rulesChanged={false}
          unopenable={false}
          onRetryChange={() => undefined}
          onReturnToLibrary={() => game.open({ kind: 'library' })}
        />
      }
    >
      {(input) => (
        <AttemptBody attempt={input().attempt} source={input().source} />
      )}
    </Show>
  );
}
