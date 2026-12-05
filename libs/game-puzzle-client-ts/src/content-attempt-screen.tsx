import {
  projectAttemptHistory,
  projectAttemptPosition,
} from '@libs/game-puzzle-shared-ts/attempt-library';
import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type { ContentBody } from '@libs/game-puzzle-shared-ts/content-types';
import { packProgress } from '@libs/game-puzzle-shared-ts/pack-progress';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { contentPlaceOf } from '@libs/puzzle-draft-client-ts/content-places';
import {
  type ContentGame,
  useContentGame,
  useContentPlace,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { dynamic, type JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { ContentAttemptControls } from './content-attempt-controls';
import {
  ContentAttemptNext,
  ContentAttemptNextButton,
  useNextPuzzle,
  usePackCompleted,
} from './content-attempt-next';
import {
  ContentAttemptReplay,
  ContentAttemptRestartConfirm,
  useContentAttemptRestart,
} from './content-attempt-restart';
import { contentAttemptStatus } from './content-attempt-status';
import {
  ContentKeptPositions,
  ContentPositionConfirm,
  useContentPositionChoice,
} from './content-kept-positions';
import { isTransientConnectionError } from './content-sync-error';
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
  const packComplete = usePackCompleted(
    () => props.attempt,
    () => standing.progress()?.complete ?? false
  );
  useContentAttemptCues({
    shown: () => ({
      attemptId: props.attempt.id,
      definition: props.source.definition,
      read: standing.read(),
      state: standing.progress()?.state,
      complete: standing.progress()?.complete ?? false,
      packComplete: packComplete(),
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

type AttemptSlots = {
  readonly player: JSX.Element;
  readonly support: JSX.Element;
  readonly wayOn: JSX.Element;
  readonly replay: JSX.Element;
  readonly controls: JSX.Element;
  readonly keptPositions: JSX.Element;
  readonly confirms: JSX.Element;
};

type AttemptSlotInput = {
  readonly attempt: ContentAttempt;
  readonly source: ContentBody;
  readonly writer: ReturnType<typeof useAttemptStanding>['writer'];
  readonly progress: ReturnType<typeof useAttemptStanding>['progress'];
  readonly rulesChanged: ReturnType<typeof useAttemptStanding>['rulesChanged'];
  readonly unreadable: ReturnType<typeof useAttemptStanding>['unreadable'];
  readonly restart: ReturnType<typeof useContentAttemptRestart>;
  readonly position: ReturnType<typeof useContentPositionChoice>;
  readonly play: (action: string) => void;
};

function attemptPlaySlots(
  input: AttemptSlotInput
): Pick<AttemptSlots, 'player' | 'support' | 'wayOn' | 'replay'> {
  return {
    get player() {
      return (
        <AttemptPlayer
          attempt={input.attempt}
          source={input.source}
          state={input.progress()?.state}
          disabled={input.rulesChanged()}
          onAction={input.play}
        />
      );
    },
    get support() {
      return (
        <AttemptSupport
          attempt={input.attempt}
          source={input.source}
          state={input.progress()?.state}
          disabled={input.rulesChanged()}
          onAction={input.play}
        />
      );
    },
    get wayOn() {
      return (
        <ContentAttemptNext
          attempt={input.attempt}
          complete={input.progress()?.complete ?? false}
        />
      );
    },
    get replay() {
      return <ContentAttemptReplay tools={input.restart} />;
    },
  };
}

function attemptControlSlots(
  input: AttemptSlotInput
): Pick<AttemptSlots, 'controls' | 'keptPositions' | 'confirms'> {
  return {
    get controls() {
      return (
        <ContentAttemptControls
          writer={input.writer}
          restart={input.restart}
          progress={input.rulesChanged() ? null : input.progress()}
          unreadable={input.unreadable()}
        />
      );
    },
    get keptPositions() {
      return (
        <ContentKeptPositions
          attempt={input.attempt}
          disabled={input.writer.pending()}
          onSelect={input.position.select}
        />
      );
    },
    get confirms() {
      return (
        <AttemptConfirms restart={input.restart} position={input.position} />
      );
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
  const { writer, rulesChanged, unreadable, progress, read, figures, next } =
    useAttemptStanding(props);
  const play = useAttemptPlay(props, { writer, read, progress });
  const slotInput: AttemptSlotInput = {
    get attempt() {
      return props.attempt;
    },
    get source() {
      return props.source;
    },
    writer,
    progress,
    rulesChanged,
    unreadable,
    restart,
    position,
    play,
  };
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
      next={
        next() === null ? undefined : (
          <ContentAttemptNextButton attempt={props.attempt} complete />
        )
      }
      {...attemptPlaySlots(slotInput)}
      {...attemptControlSlots(slotInput)}
      onRetryChange={writer.retry}
      onReturnToLibrary={() => game.open({ kind: 'library' })}
    />
  );
}

function AttemptUnavailable(props: {
  attemptId: string;
  attempt: ContentAttempt | undefined;
  status: ContentAttemptStatus;
  denial: DenialView | undefined;
  game: ReturnType<typeof useContentGame>;
  nav: ReturnType<typeof useContentPlace>;
}): JSX.Element {
  return (
    <PuzzlePackStageScreenView
      status={props.status}
      denial={props.denial}
      place={contentPlaceOf('attempt', props.nav.place())}
      onOpen={props.nav.open}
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
      onReturnToLibrary={() => props.game.open({ kind: 'library' })}
    />
  );
}

function attemptSourceOf(
  data: ReturnType<typeof useContentLibraryState>,
  attempt: ContentAttempt | undefined
): ContentBody | undefined {
  return attempt?.mode === 'playtest'
    ? data.content().drafts.find((entry) => entry.id === attempt.source_id)
    : data.content().revisions.find((entry) => entry.id === attempt?.source_id);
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
  const source = createMemo(() => attemptSourceOf(data, attempt()));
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
        <AttemptUnavailable
          attemptId={props.attemptId}
          attempt={attempt()}
          status={status()}
          denial={denial()}
          game={game}
          nav={nav}
        />
      }
    >
      {(input) => (
        <AttemptBody attempt={input().attempt} source={input().source} />
      )}
    </Show>
  );
}
