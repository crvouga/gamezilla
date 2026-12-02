import {
  projectAttemptHistory,
  projectAttemptPosition,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import type {
  AttemptHistory,
  ContentAttempt,
} from '@libs/game-puzzle-shared-ts/attempt-types';
import type { ContentBody } from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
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
  ContentAttemptReplay,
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
  type PuzzlePackStageScreenViewProps,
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

type ShownStanding = {
  readonly attemptId: string;
  readonly standing: ReturnType<typeof projectAttemptPosition>;
  readonly read: boolean;
};

function createShownStanding(args: {
  readonly game: ContentGame;
  readonly data: ReturnType<typeof useContentLibraryState>;
  readonly attempt: () => ContentAttempt;
  readonly source: () => ContentBody;
  readonly expected: () => AttemptHistory | null;
}) {
  return createMemo<ShownStanding>((previous) => {
    const attempt = args.attempt();
    const definition = args.source().definition;
    const expected = args.expected();
    if (expected !== null)
      return {
        attemptId: attempt.id,
        read: true,
        standing: projectAttemptHistory({
          history: expected,
          definition,
          game: args.game.content,
        }),
      };
    const saved = args.data
      .play()
      .positions.find((entry) => entry.id === attempt.current_position_id);
    if (saved === undefined)
      return previous?.attemptId === attempt.id
        ? previous
        : { attemptId: attempt.id, read: false, standing: null };
    return {
      attemptId: attempt.id,
      read: true,
      standing: projectAttemptPosition({
        position: saved,
        definition,
        game: args.game.content,
      }),
    };
  });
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
  const shown = createShownStanding({
    game,
    data,
    attempt: () => props.attempt,
    source: () => props.source,
    expected: writer.expected,
  });
  const progress = () => shown().standing;
  const read = () => shown().read;
  const play = (action: string) => writer.execute({ kind: 'play', action });
  const figures = createMemo(() =>
    attemptFigures(game, props.source.definition, progress()?.state)
  );
  const next = useNextPuzzle(
    () => props.attempt,
    () => progress()?.complete ?? false
  );
  return {
    writer,
    play,
    rulesChanged,
    unreadable,
    progress,
    read,
    figures,
    next,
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

type AttemptStanding = ReturnType<typeof useAttemptStanding>;

type AttemptSlotInput = {
  readonly attempt: () => ContentAttempt;
  readonly source: () => ContentBody;
  readonly standing: AttemptStanding;
  readonly restart: ReturnType<typeof useContentAttemptRestart>;
  readonly position: ReturnType<typeof useContentPositionChoice>;
};

type AttemptSlots = Pick<
  PuzzlePackStageScreenViewProps,
  | 'player'
  | 'support'
  | 'wayOn'
  | 'next'
  | 'replay'
  | 'controls'
  | 'keptPositions'
  | 'confirms'
>;

function AttemptControlsSlot(props: {
  restart: ReturnType<typeof useContentAttemptRestart>;
  standing: AttemptStanding;
}): JSX.Element {
  return (
    <ContentAttemptControls
      writer={props.standing.writer}
      restart={props.restart}
      progress={
        props.standing.rulesChanged() ? null : props.standing.progress()
      }
      unreadable={props.standing.unreadable()}
    />
  );
}

function AttemptKeptSlot(props: {
  attempt: ContentAttempt;
  standing: AttemptStanding;
  position: ReturnType<typeof useContentPositionChoice>;
}): JSX.Element {
  return (
    <ContentKeptPositions
      attempt={props.attempt}
      disabled={props.standing.writer.pending()}
      onSelect={props.position.select}
    />
  );
}

/** The next-puzzle button, or nothing (`undefined`) when the pack has no next puzzle. */
function nextButtonSlot(
  attempt: ContentAttempt,
  hasNext: boolean
): JSX.Element {
  if (!hasNext) return undefined;
  return <ContentAttemptNextButton attempt={attempt} complete />;
}

function attemptSlots(input: AttemptSlotInput): AttemptSlots {
  const { standing, restart, position } = input;
  return {
    get player() {
      return (
        <AttemptPlayer
          attempt={input.attempt()}
          source={input.source()}
          state={standing.progress()?.state}
          disabled={standing.rulesChanged()}
          onAction={standing.play}
        />
      );
    },
    get support() {
      return (
        <AttemptSupport
          attempt={input.attempt()}
          source={input.source()}
          state={standing.progress()?.state}
          disabled={standing.rulesChanged()}
          onAction={standing.play}
        />
      );
    },
    get wayOn() {
      return (
        <ContentAttemptNext
          attempt={input.attempt()}
          complete={standing.progress()?.complete ?? false}
        />
      );
    },
    get next() {
      return nextButtonSlot(input.attempt(), standing.next() !== null);
    },
    get replay() {
      return <ContentAttemptReplay tools={restart} />;
    },
    get controls() {
      return <AttemptControlsSlot restart={restart} standing={standing} />;
    },
    get keptPositions() {
      return (
        <AttemptKeptSlot
          attempt={input.attempt()}
          standing={standing}
          position={position}
        />
      );
    },
    get confirms() {
      return <AttemptConfirms restart={restart} position={position} />;
    },
  };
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
  const standing = useAttemptStanding(props);
  const slots = attemptSlots({
    attempt: () => props.attempt,
    source: () => props.source,
    standing,
    restart,
    position,
  });
  return (
    <PuzzlePackStageScreenView
      status="ready"
      place={contentPlaceOf('attempt', nav.place())}
      onOpen={nav.open}
      figures={standing.figures()}
      figuresPlacement={game.client.frame.figuresPlacement}
      attempt={summaryOf(props.attempt, props.source)}
      pack={packPlace(props.attempt, data)}
      playtest={props.attempt.mode === 'playtest'}
      saving={standing.writer.pending()}
      changeError={standing.writer.error()}
      complete={standing.progress()?.complete ?? false}
      solvedBefore={savedCompletion(data, props.attempt)}
      rulesChanged={standing.rulesChanged()}
      unopenable={standing.read() && standing.progress() === null}
      unreadable={standing.unreadable()}
      onRetryChange={standing.writer.retry}
      onReturnToLibrary={() => game.open({ kind: 'library' })}
      {...slots}
    />
  );
}

function AttemptFallback(props: {
  attemptId: string;
  attempt: ContentAttempt | undefined;
  status: ContentAttemptStatus;
  source: ContentBody | undefined;
  denial: DenialView | undefined;
}): JSX.Element {
  const game = useContentGame();
  const nav = useContentPlace();
  return (
    <PuzzlePackStageScreenView
      status={props.status}
      denial={props.denial}
      place={contentPlaceOf('attempt', nav.place())}
      onOpen={nav.open}
      attempt={summaryOf(
        props.attempt ?? {
          id: props.attemptId,
          source_id: '',
          pack_revision_id: null,
        },
        undefined
      )}
      playtest={props.attempt?.mode === 'playtest'}
      saving={false}
      changeError={null}
      complete={false}
      rulesChanged={false}
      unopenable={false}
      onRetryChange={() => undefined}
      onReturnToLibrary={() => game.open({ kind: 'library' })}
    />
  );
}

/** `PuzzlePackStageScreenView` wired to the attempt library and permissions. */
export function ContentAttemptScreen(props: {
  attemptId: string;
}): JSX.Element {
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
  const bodyInput = createMemo(() => {
    const current = attempt();
    const played = source();
    if (denial() !== undefined) return null;
    return current === undefined || played === undefined
      ? null
      : { attempt: current, source: played };
  });
  const status = (): ContentAttemptStatus => {
    if (attempt() === undefined) return data.isFetching() ? 'loading' : 'gone';
    return source() === undefined ? 'missing' : 'ready';
  };
  return (
    <Show
      when={bodyInput()}
      fallback={
        <AttemptFallback
          attemptId={props.attemptId}
          attempt={attempt()}
          status={status()}
          source={source()}
          denial={denial()}
        />
      }
    >
      {(input) => (
        <AttemptBody attempt={input().attempt} source={input().source} />
      )}
    </Show>
  );
}
