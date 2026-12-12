import { ContentDifficultyChip } from '@libs/puzzle-publication-client-ts/content-chips';
import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { MetricStrip } from '@pkgs/ui-root-client-ts/metric-strip';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type {
  ContentAttemptPack,
  PuzzlePackStageScreenViewProps,
} from './puzzle-pack-stage-screen-view';

function AttemptFigures(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={
        props.figuresPlacement !== 'board' && (props.figures?.length ?? 0) > 0
      }
    >
      <MetricStrip
        aria-label={t`This attempt`}
        dataSet={{ testid: 'puzzle-attempt-figures' }}
        metrics={(props.figures ?? []).map((figure) => ({
          label: figure.label,
          value: figure.value,
        }))}
      />
    </Show>
  );
}

function completionSaved(props: PuzzlePackStageScreenViewProps): boolean {
  return (
    props.complete &&
    props.playtest !== true &&
    !props.saving &&
    !props.changeError
  );
}

function SaveStatusMessage(
  props: Pick<PuzzlePackStageScreenViewProps, 'saving' | 'changeError'>
): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      {props.saving
        ? t`Saving your position…`
        : props.changeError
          ? t`Your previous position is still saved on this device.`
          : t`Progress saved on this device.`}
    </>
  );
}

/** Where the last change stands: saved, or still being saved. */
export function ContentAttemptSaveStatus(
  props: PuzzlePackStageScreenViewProps & {
    readonly announceOnly?: boolean | undefined;
  }
): JSX.Element {
  const settled = () => props.announceOnly === true;
  const line = (
    <P
      role="status"
      variant="caption"
      tone="secondary"
      dataSet={{ testid: 'content-position-save-status' }}
    >
      <SaveStatusMessage
        saving={props.saving}
        changeError={props.changeError}
      />
    </P>
  );
  return (
    <Show when={settled()} fallback={line}>
      <VisuallyHidden>{line}</VisuallyHidden>
    </Show>
  );
}

function PackPlace(props: { pack: ContentAttemptPack }): JSX.Element {
  return (
    <Text variant="inherit" testId="puzzle-attempt-pack-place">
      <Trans>
        Puzzle {props.pack.position} of {props.pack.total} in {props.pack.title}
      </Trans>
    </Text>
  );
}

function PackTrack(props: { pack: ContentAttemptPack }): JSX.Element {
  const { t } = useLingui();
  return (
    <ProgressBar
      size="sm"
      progress={props.pack.position / Math.max(1, props.pack.total)}
      accessibleLabel={t`Puzzle ${props.pack.position} of ${props.pack.total}`}
      dataSet={{ testid: 'puzzle-attempt-pack-track' }}
    />
  );
}

function AttemptCompletion(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.complete}>
      <Notice dataSet={{ testid: 'content-attempt-complete' }}>
        <P variant="bodyBold">
          {props.playtest
            ? t`Playtest solved`
            : completionSaved(props)
              ? t`Completion saved`
              : t`Puzzle solved`}
        </P>
        <P variant="caption">
          <Show
            when={!props.playtest}
            fallback={t`Return to the builder to validate and publish this puzzle.`}
          >
            <Text
              variant="inherit"
              role="status"
              testId="content-position-save-status"
            >
              <SaveStatusMessage
                saving={props.saving}
                changeError={props.changeError}
              />
            </Text>
            <Show when={completionSaved(props)}>
              {' '}
              {t`You can keep playing or choose another puzzle.`}
            </Show>
          </Show>
        </P>
      </Notice>
    </Show>
  );
}

function SolvedBeforeNote(props: PuzzlePackStageScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show
        when={!props.complete && !props.playtest && props.solvedBefore === true}
      >
        <P
          variant="caption"
          tone="secondary"
          testId="content-attempt-solved-before"
        >
          {t`Solved before. Your completion stays saved.`}
        </P>
      </Show>
    </>
  );
}

function AttemptPanel(props: PuzzlePackStageScreenViewProps): JSX.Element {
  return (
    <GameSection
      title={
        <Show when={props.pack} fallback={<Trans>This puzzle</Trans>}>
          {(pack) => <PackPlace pack={pack()} />}
        </Show>
      }
      dataSet={{ testid: 'puzzle-attempt-panel' }}
    >
      <Show when={props.pack}>{(pack) => <PackTrack pack={pack()} />}</Show>
      <Show when={props.attempt.difficulty}>
        {(difficulty) => (
          <StackHorizontal testId="puzzle-attempt-difficulty">
            <ContentDifficultyChip difficulty={difficulty()} />
          </StackHorizontal>
        )}
      </Show>
      <Show when={(props.pack ?? null) !== null || props.playtest}>
        <StackVertical
          gap="sm"
          dataSet={{ testid: 'puzzle-attempt-pack-actions' }}
        >
          {props.wayOn}
        </StackVertical>
      </Show>
      <AttemptFigures {...props} />
      <Show when={!props.complete || props.playtest}>
        <ContentAttemptSaveStatus {...props} />
      </Show>
      <Show when={props.playtest}>
        <Notice>
          <Trans>
            Playtest: this uses the real puzzle rules. It does not count toward
            personal or pack completion.
          </Trans>
        </Notice>
      </Show>
      <AttemptCompletion {...props} />
      <SolvedBeforeNote {...props} />
    </GameSection>
  );
}

const RETURN_BOARD_SHORTCUTS = ['escape', 'p'] as const;

/**
 * `progress`: where the attempt stands (its place in its pack and the way
 * on, the game's figures, the save status, the completion), then the
 * earlier positions kept for it, and the way back to the board.
 */
export function ContentAttemptProgressView(props: {
  view: PuzzlePackStageScreenViewProps;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="lg" dataSet={{ testid: 'content-attempt-progress' }}>
      <AttemptPanel {...props.view} />
      {props.view.keptPositions}
      <Button
        title={t`Done`}
        intent="neutral"
        variant="outline"
        size="lg"
        fullWidth
        keyHint="Esc"
        shortcuts={RETURN_BOARD_SHORTCUTS}
        aria-keyshortcuts="Escape P"
        onClick={() => props.view.onOpen({ screen: 'attempt' })}
        dataSet={{ testid: 'content-return-board' }}
      />
    </StackVertical>
  );
}
