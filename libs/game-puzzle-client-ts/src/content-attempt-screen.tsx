import {
  projectAttemptHistory,
  projectAttemptPosition,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type { ContentBody } from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { dynamic, type JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { ContentAttemptControls } from './content-attempt-controls';
import {
  ContentAttemptNext,
  ContentAttemptNextButton,
  useNextPuzzle,
} from './content-attempt-next';
import {
  ContentAttemptRestartConfirm,
  useContentAttemptRestart,
} from './content-attempt-restart';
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

/** Where the attempt's puzzle sits in the pack it is played from. */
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

/** Whether the game can read the puzzle content at all. */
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

/** A completion of this puzzle is already saved for the person. */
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

/** Where the attempt's saved position stands under this app's rules. */
function useAttemptStanding(props: {
  attempt: ContentAttempt;
  source: ContentBody;
}) {
  const game = useContentGame();
  const data = useContentLibraryState();
  // Changes show at once, ahead of their save, so play never waits on it.
  const writer = useContentAttemptChange(
    () => props.attempt,
    () => props.source.definition
  );
  // An edition plays only under the rules it was published with.
  const rulesChanged = () =>
    props.attempt.rules_version !== game.content.rulesVersion;
  // A puzzle that cannot be read stays unreadable in a restarted attempt.
  const unreadable = createMemo(() => !readable(game, props.source));
  const shown = createMemo<{
    readonly attemptId: string;
    readonly standing: ReturnType<typeof projectAttemptPosition>;
    /** The saved position has been read here (or played ahead of it). */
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
    // The attempt names its new position before that position is read here:
    // what it showed stays until then, so its player is never taken away.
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
  // Not yet read is not unopenable: the board's place stays quiet until then.
  const read = () => shown().read;
  // The game's own figures for where the attempt stands, by its labels.
  const figures = createMemo(() =>
    attemptFigures(game, props.source.definition, progress()?.state)
  );
  // The pack's next unfinished puzzle, once this one is solved.
  const next = useNextPuzzle(
    () => props.attempt,
    () => progress()?.complete ?? false
  );
  return { writer, rulesChanged, unreadable, progress, read, figures, next };
}

/** The game's quieter aids beside its player, on the same saved position. */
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

/** The attempt's confirmation dialogs: restarting, and an earlier position. */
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

/** The game's player on the attempt's saved position. */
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

/** One attempt on its small screens, wired to its saved positions and changes. */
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
          onAction={(action) => writer.execute({ kind: 'play', action })}
        />
      }
      support={
        <AttemptSupport
          attempt={props.attempt}
          source={props.source}
          state={progress()?.state}
          disabled={rulesChanged()}
          onAction={(action) => writer.execute({ kind: 'play', action })}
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
      return decision();
    },
  });
  /** The attempt and what it plays, once it may open. */
  const bodyInput = createMemo(() => {
    const current = attempt();
    const played = source();
    if (denial() !== undefined) return null;
    return current === undefined || played === undefined
      ? null
      : { attempt: current, source: played };
  });
  const status = (): ContentAttemptStatus => {
    // An attempt asked for by id may still be on its way.
    if (attempt() === undefined) return data.isFetching() ? 'loading' : 'gone';
    return source() === undefined ? 'missing' : 'ready';
  };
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
