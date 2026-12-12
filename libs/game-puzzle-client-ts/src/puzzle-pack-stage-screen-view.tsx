import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import type { ContentAttemptPlace } from '@libs/puzzle-draft-client-ts/content-places';
import type { PuzzleContentFrame } from '@libs/puzzle-draft-client-ts/puzzle-content-client';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { GameResultCard } from '@pkgs/game-ui-client-ts/game-stage-overlay';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { ArrowRightIcon, ListChecksIcon } from '@pkgs/ui-root-client-ts/icons';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Match, Show, Switch } from 'solid-js';
import {
  ContentAttemptProgressView,
  ContentAttemptSaveStatus,
} from './content-attempt-progress-view';

export type ContentAttemptStatus = 'loading' | 'gone' | 'missing' | 'ready';

export type ContentAttemptSummary = {
  readonly id: string;
  readonly sourceId: string;
  readonly packRevisionId: string | null;
  readonly title: string;
  readonly difficulty: string;
  readonly description: string;
};

export type ContentAttemptPack = {
  readonly title: string;
  readonly position: number;
  readonly total: number;
};

export type AttemptFigure = {
  readonly key: string;
  readonly label: string;
  readonly value: string;
};

export type PuzzlePackStageScreenViewProps = {
  readonly status: ContentAttemptStatus;
  /** Set when the person may not change this attempt. */
  readonly denial?: DenialView | undefined;
  /** The small screen shown: the board, or where the attempt stands. */
  readonly place: ContentAttemptPlace;
  readonly onOpen: (place: ContentAttemptPlace) => void;
  readonly attempt: ContentAttemptSummary;
  /** The pack this attempt is played from; absent for a puzzle on its own. */
  readonly pack?: ContentAttemptPack | null | undefined;
  /** A private playtest of a draft: it counts toward no completion. */
  readonly playtest: boolean;
  /** The last change is still being saved. */
  readonly saving: boolean;
  /** Why the last change was not saved; the earlier position is kept. */
  readonly changeError: string | null;
  readonly complete: boolean;
  /** True when completing this attempt finishes every puzzle in the pack. */
  readonly packComplete?: boolean | undefined;
  /**
   * A completion of this puzzle is already saved. Once the board is played
   * away from solved (a restart, an undo), the panel says so quietly
   * instead of repeating the full completion message.
   */
  readonly solvedBefore?: boolean | undefined;
  /** Published under rules this app version does not have. */
  readonly rulesChanged: boolean;
  /** The saved position cannot be projected onto the board. */
  readonly unopenable: boolean;
  /** The puzzle itself cannot be read, so restarting cannot help either. */
  readonly unreadable?: boolean | undefined;
  /** `attempt`: the game's player on the attempt's position. */
  readonly player?: JSX.Element;
  /** `attempt`: undo / redo and restart. */
  readonly controls?: JSX.Element;
  readonly replay?: JSX.Element;
  /**
   * `attempt`: once solved, straight onto the pack's next unfinished
   * puzzle, or to the next pack once this one is finished; the bar's one
   * filled command when set.
   */
  readonly next?: JSX.Element;
  /** `attempt`: the player's quieter aids, under its commands. */
  readonly support?: JSX.Element;
  /**
   * `progress`: the attempt's way on — a pack puzzle's next puzzle and its
   * overview, a playtest's way back to its builder.
   */
  readonly wayOn?: JSX.Element;
  /** `progress`: earlier kept continuations to choose from. */
  readonly keptPositions?: JSX.Element;
  /**
   * The game's own figures for where the attempt stands, by its labels
   * (`Connected pairs 2`, `Moves 12`); empty when it gives none.
   */
  readonly figures?: readonly AttemptFigure[] | undefined;
  readonly figuresPlacement?: PuzzleContentFrame['figuresPlacement'];
  /** The attempt's confirmation dialogs, kept whichever place is shown. */
  readonly confirms?: JSX.Element;
  readonly onRetryChange: () => void;
  readonly onNextPack?: (() => void) | undefined;
  readonly onReturnToLibrary: () => void;
};

function RulesChangedNotice(
  props: PuzzlePackStageScreenViewProps
): JSX.Element {
  return (
    <Show when={props.rulesChanged}>
      <Notice
        tone="warning"
        dataSet={{ testid: 'content-attempt-rules-changed' }}
      >
        <Trans>
          This puzzle needs a version of the app with its rules. Your saved
          attempt stays kept; update the app to continue it.
        </Trans>
      </Notice>
    </Show>
  );
}

function ChangeNotSaved(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.changeError}>
      {(error) => (
        <ErrorState
          variant="compact"
          title={t`Your change was not saved`}
          body={error()}
          retry={{
            onClick: props.onRetryChange,
            dataSet: { testid: 'content-retry-position' },
          }}
        />
      )}
    </Show>
  );
}

function AttemptAlerts(props: PuzzlePackStageScreenViewProps): JSX.Element {
  return (
    <>
      <RulesChangedNotice {...props} />
      <ToastStack>
        <ChangeNotSaved {...props} />
      </ToastStack>
    </>
  );
}

function figuresText(props: PuzzlePackStageScreenViewProps): string {
  return (props.figures ?? [])
    .map((figure) => `${figure.label} ${figure.value}`)
    .join(' · ');
}

function AttemptFacts(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show when={props.pack}>
        {(pack) => (
          <Badge
            intent="neutral"
            label={t`${pack().position} of ${pack().total}`}
            dataSet={{ testid: 'puzzle-attempt-position' }}
          />
        )}
      </Show>
      <Show when={figuresText(props) !== ''}>
        <Text
          variant="label"
          tone="secondary"
          wrap="nowrap"
          numeral
          testId="puzzle-attempt-status-figures"
        >
          {figuresText(props)}
        </Text>
      </Show>
      <ContentAttemptSaveStatus {...props} announceOnly />
    </>
  );
}

function SolvedCard(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const title = () =>
    props.packComplete === true ? t`Pack complete!` : t`Puzzle solved!`;
  return (
    <GameResultCard
      tone="won"
      title={title()}
      live
      titleDataSet={{ testid: 'puzzle-solved-title' }}
      dataSet={{ testid: 'puzzle-solved' }}
    >
      <SpeakingAvatar
        mood="pleased"
        hushed
        message={
          props.packComplete && props.pack
            ? t`You finished every puzzle in ${props.pack.title}.`
            : t`You found it.`
        }
      />
    </GameResultCard>
  );
}

const PROGRESS_SHORTCUTS = ['p'] as const;

function OpenProgress(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const lead = () =>
    props.complete && !props.packComplete && props.next === undefined;
  return (
    <Button
      title={lead() ? t`What next` : t`Progress`}
      icon={ListChecksIcon}
      intent={lead() ? 'primary' : 'neutral'}
      variant={lead() ? 'solid' : 'outline'}
      size="md"
      keyHint="P"
      shortcuts={PROGRESS_SHORTCUTS}
      onClick={() => props.onOpen({ screen: 'progress' })}
      dataSet={{
        testid: 'content-open-progress',
        complete: String(props.complete),
      }}
    />
  );
}

function Unopenable(props: PuzzlePackStageScreenViewProps): JSX.Element {
  return (
    <Notice tone="error">
      <Show
        when={props.unreadable === true}
        fallback={
          <Trans>
            This saved position cannot be opened. Choose another kept
            continuation under Progress, or restart. Your earlier attempt stays
            saved.
          </Trans>
        }
      >
        <Trans>
          This puzzle cannot be opened. Your attempt stays saved. Return to the
          library to choose another puzzle.
        </Trans>
      </Show>
    </Notice>
  );
}

function attemptDataSet(props: PuzzlePackStageScreenViewProps) {
  return {
    testid: 'content-attempt',
    attemptid: props.attempt.id,
    sourceid: props.attempt.sourceId,
    packrevisionid: props.attempt.packRevisionId ?? '',
    place: props.place.screen,
  };
}

function SolvedPrimaryAction(
  props: PuzzlePackStageScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.packComplete}
      fallback={props.next ?? <OpenProgress {...props} />}
    >
      <Button
        title={t`Next pack`}
        icon={ArrowRightIcon}
        intent="primary"
        variant="solid"
        size="md"
        onClick={props.onNextPack ?? props.onReturnToLibrary}
        dataSet={{ testid: 'content-next-pack' }}
      />
    </Show>
  );
}

function AttemptBoardActions(
  props: PuzzlePackStageScreenViewProps
): JSX.Element {
  return (
    <>
      {props.controls}
      <Show
        when={!props.complete || props.packComplete || props.next !== undefined}
      >
        <OpenProgress {...props} />
      </Show>
      <Show when={!props.complete}>{props.next}</Show>
    </>
  );
}

function AttemptStageSession(
  props: PuzzlePackStageScreenViewProps & {
    readonly resultDismissed: boolean;
    readonly onResultDismissedChange: (dismissed: boolean) => void;
  }
): JSX.Element {
  const { t } = useLingui();
  const solved = () => props.complete && !props.unopenable;
  const device = useSpaceSessionStatus();
  return (
    <FixedGameSession
      dataSet={{ 'puzzle-attempt': 'true' }}
      notices={<ChangeNotSaved {...props} />}
      dismissOnBackdrop={false}
      initialResultDismissed={props.resultDismissed}
      onResultDismissedChange={props.onResultDismissedChange}
      dialogLabel={
        props.packComplete === true ? t`Pack complete` : t`Puzzle solved`
      }
      sheet={
        <Show when={solved()}>
          <SolvedCard {...props} />
        </Show>
      }
      primaryAction={
        <Show when={solved() && !device?.readOnly}>
          <SolvedPrimaryAction {...props} />
        </Show>
      }
      actions={
        device?.readOnly ? undefined : <AttemptBoardActions {...props} />
      }
      sheetActions={
        <Show when={!device?.readOnly}>
          {props.replay}
          <Show when={props.packComplete || props.next !== undefined}>
            <OpenProgress {...props} />
          </Show>
        </Show>
      }
    >
      {(information) => (
        <GameBoardStage
          information={information}
          players={<RulesChangedNotice {...props} />}
          workspace
        >
          <Show when={!props.unopenable} fallback={<Unopenable {...props} />}>
            {props.player}
            <Show when={!device?.readOnly}>{props.support}</Show>
          </Show>
        </GameBoardStage>
      )}
    </FixedGameSession>
  );
}

function AttemptStage(
  props: PuzzlePackStageScreenViewProps & {
    readonly resultDismissed: boolean;
    readonly onResultDismissedChange: (dismissed: boolean) => void;
  }
): JSX.Element {
  return (
    <GameScreen
      screenId="puzzle-pack-stage"
      dataSet={attemptDataSet(props)}
      title={props.attempt.title}
      keepTitle
      facts={<AttemptFacts {...props} />}
    >
      <AttemptStageSession {...props} />
    </GameScreen>
  );
}

function AttemptProgress(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <EmbeddedScreen
      screenId="puzzle-pack-stage-progress"
      dataSet={attemptDataSet(props)}
      title={props.attempt.title}
      subtitle={t`Where this attempt stands`}
    >
      <AttemptAlerts {...props} />
      <ContentAttemptProgressView view={props} />
    </EmbeddedScreen>
  );
}

function AttemptUnavailable(props: {
  gone: boolean;
  onReturnToLibrary: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <ErrorState
      title={
        props.gone
          ? t`This attempt is no longer here`
          : t`This puzzle has not reached this device`
      }
      body={
        props.gone
          ? t`It was removed, or it belongs to another account. Return to puzzles to continue another.`
          : t`Return to puzzles, reconnect and open the attempt again. Your progress stays saved.`
      }
      secondary={{
        label: t`Return to puzzles`,
        onClick: () => props.onReturnToLibrary(),
      }}
    />
  );
}

function useSolvedDialogMemory(props: PuzzlePackStageScreenViewProps) {
  const [dismissed, setDismissed] = createSignal(false);
  createEffect(
    () => props.attempt.id,
    (_id, previousId) => {
      if (previousId !== undefined) setDismissed(false);
    }
  );
  createEffect(
    () => props.complete,
    (complete) => {
      if (!complete) setDismissed(false);
    }
  );
  createEffect(
    () => props.place.screen === 'progress' && props.complete,
    (viewedProgress) => {
      if (viewedProgress) setDismissed(true);
    }
  );
  return [dismissed, setDismissed] as const;
}

function AttemptDenied(props: {
  denial: DenialView;
  onReturnToLibrary: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <DenialSurfaceView
      denial={{
        ...props.denial,
        action: props.denial.action ?? {
          label: t`Return to puzzles`,
          onPress: () => props.onReturnToLibrary(),
        },
      }}
    />
  );
}

/**
 * A saved attempt at a published puzzle or a private playtest,
 * presentational, as two small screens. `attempt` is the stage: the
 * puzzle's title and difficulty, what it asks, the game's player on the
 * saved position, the save status as its one status line, undo, redo and
 * restart, and one control onward. `progress` is where the attempt stands:
 * its place in its pack and the next puzzle, the game's figures, the save
 * status, the completion, and the kept positions. A change that was not
 * saved and rules this app lacks are said on both — or loading, denied,
 * gone and not-on-this-device states. Player, commands and dialogs arrive as slots.
 */
export function PuzzlePackStageScreenView(
  props: PuzzlePackStageScreenViewProps
): JSX.Element {
  const [resultDismissed, setResultDismissed] = useSolvedDialogMemory(props);
  return (
    <Switch>
      <Match when={props.status === 'loading'}>
        <LoadingState />
      </Match>
      <Match when={props.denial}>
        {(denial) => (
          <AttemptDenied
            denial={denial()}
            onReturnToLibrary={props.onReturnToLibrary}
          />
        )}
      </Match>
      <Match when={props.status === 'ready'}>
        <Switch>
          <Match when={props.place.screen === 'attempt'}>
            <AttemptStage
              {...props}
              resultDismissed={resultDismissed()}
              onResultDismissedChange={setResultDismissed}
            />
          </Match>
          <Match when={props.place.screen === 'progress'}>
            <AttemptProgress {...props} />
          </Match>
        </Switch>
        {props.confirms}
      </Match>
      <Match when={props.status === 'gone' || props.status === 'missing'}>
        <AttemptUnavailable
          gone={props.status === 'gone'}
          onReturnToLibrary={props.onReturnToLibrary}
        />
      </Match>
    </Switch>
  );
}
