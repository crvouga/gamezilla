import { t } from '@lingui/core/macro';
import {
  GameMoveList,
  type GameMoveListEntry,
} from '@pkgs/game-ui-client-ts/game-move-list';
import { GameMoveSteps } from '@pkgs/game-ui-client-ts/game-move-steps';
import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { GameSeatSwatch } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import {
  FixedGameSession,
  StageDetails,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import { GameTurnPill } from '@pkgs/game-ui-client-ts/game-turn-pill';
import { Plural, Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowLeftIcon,
  ChevronsRightIcon,
  ListChecksIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show, untrack } from 'solid-js';
import { CoachReviewCommands } from './coach-review-commands';
import { CoachReviewPanel, gradeBadge } from './coach-review-view';
import { FrameNoticesView } from './game-frame-shell';
import { FrameStage } from './game-frame-stage';
import { FrameErrorView, FrameStatusView } from './game-frame-status-view';
import type { FrameRecord } from './game-frame-view-types';
import type {
  FramePlaceProps,
  FramePlayProps,
} from './game-session-screen-view';
import { ReplayPrompt } from './session-coach';
import { createRailCommands } from './use-rail-commands';

export type FrameReviewHandlers = {
  readonly onSeek: (ply: number) => void;
  readonly onReturnLive: () => void;
  readonly onSelectRecord: (selection: string) => void;
  readonly onOpenHistory: () => void;
};

type Props = FramePlaceProps;

type RecordProps = Props & { readonly record: FrameRecord };

const LISTED_MOVES = 40;

function firstListed(record: FrameRecord): number {
  return Math.max(0, record.moves.length - LISTED_MOVES);
}

export function recordReviewing(record: FrameRecord | null): boolean {
  return (
    record !== null &&
    (record.selection !== 'live' || record.displayedPly < record.moves.length)
  );
}

export function recordPlayed(record: FrameRecord | null): boolean {
  return record !== null && record.turns && record.moves.length > 0;
}

function EarlierMoves(props: { readonly count: number }): JSX.Element {
  return (
    <Show when={props.count > 0}>
      <P
        variant="caption"
        tone="secondary"
        dataSet={{ testid: 'game-session-earlier-moves' }}
      >
        <Plural
          value={props.count}
          one="# earlier move"
          other="# earlier moves"
        />
      </P>
    </Show>
  );
}

function moveName(
  ply: number,
  label: string,
  record: FrameRecord,
  side: string | undefined
): string {
  const word = record.moveHeading ?? '';
  const move = word === '' ? label : `${word.toLowerCase()} ${label}`;
  return side === undefined
    ? t`Move ${ply} · ${move}`
    : t`Move ${ply} · ${move}, ${side}`;
}

function useMovesLayout(): () => 'turn' | 'table' {
  const session = useSpaceSessionStatus();
  const rail = createRailCommands();
  return () =>
    session?.readOnly === true && !rail.inline() ? 'turn' : 'table';
}

function RecordMoves(
  props: RecordProps & { readonly onSelect: (ply: number) => void }
): JSX.Element {
  const layout = useMovesLayout();
  const first = createMemo(() => firstListed(props.record));
  const moves = createMemo((): readonly GameMoveListEntry[] =>
    props.record.moves.slice(first()).map((label, index) => {
      const ply = first() + index + 1;
      const mover = props.record.movers[ply - 1];
      return {
        ply,
        label,
        swatch: mover?.swatch,
        badge: gradeBadge(props.coachReview?.verdicts[ply - 1]),
        accessibleName: moveName(ply, label, props.record, mover?.sideLabel),
        testId: `game-session-review-move-${ply}`,
      };
    })
  );
  return (
    <GameMoveList
      layout={layout()}
      aria-label={t`Moves played`}
      perTurn={1}
      current={props.record.displayedPly}
      moves={moves()}
      onSelect={props.onSelect}
      leading={<EarlierMoves count={first()} />}
      heading={props.record.moveHeading || undefined}
      stripKey={t`Moves`}
      turnLabel={(turn) => <Trans>Move {turn}</Trans>}
      wrap
      ended={props.phase === 'completed' || props.phase === 'cancelled'}
    />
  );
}

function RecordOutline(props: { readonly record: FrameRecord }): JSX.Element {
  return (
    <ScrollView
      horizontal
      hideScrollbar
      role="group"
      aria-label={t`Moves`}
      dataSet={{
        'record-outline': 'true',
        testid: 'game-session-record-outline',
      }}
    >
      <StackHorizontal gap="sm">
        <For each={props.record.outline ?? []}>
          {(step) => (
            <StackHorizontal align="center" justify="between" gap="sm">
              <StackHorizontal align="center" gap="sm">
                <P variant="caption" tone="secondary">
                  {step.label}
                </P>
                <P variant={step.current ? 'label' : 'body'}>{step.detail}</P>
              </StackHorizontal>
              <Show when={step.current}>
                <Badge label={<Trans>Now</Trans>} intent="brand" size="sm" />
              </Show>
            </StackHorizontal>
          )}
        </For>
      </StackHorizontal>
    </ScrollView>
  );
}

/** The history strip opens a selected move on the review board. */
export function FrameMovesCard(props: FramePlayProps): JSX.Element {
  const review = (ply: number): void => {
    props.onSeek(ply);
    props.onOpenMoves();
  };
  return (
    <Show when={props.record?.turns === true ? props.record : null}>
      {(record) => (
        <GameSection
          title={<Trans>Moves</Trans>}
          dataSet={{
            component: 'GameSessionReview',
            testid: 'game-session-record',
          }}
        >
          <Show
            when={recordPlayed(record())}
            fallback={
              <Show
                when={(record().outline?.length ?? 0) > 0}
                fallback={
                  <P variant="caption" tone="secondary">
                    <Trans>No moves yet.</Trans>
                  </P>
                }
              >
                <RecordOutline record={record()} />
              </Show>
            }
          >
            <RecordMoves {...props} record={record()} onSelect={review} />
          </Show>
        </GameSection>
      )}
    </Show>
  );
}

function RecordSteps(props: RecordProps): JSX.Element {
  return (
    <GameMoveSteps
      aria-label={t`Moves`}
      testId="game-session-record-steps"
      shown={props.record.displayedPly}
      last={props.record.moves.length}
      atLast={!recordReviewing(props.record)}
      onSeek={(ply) => props.onSeek(ply)}
      onLast={() => props.onReturnLive()}
      labels={{
        first: t`Go to the start`,
        back: t`Previous move`,
        forward: t`Next move`,
        last: t`Go to the latest move`,
      }}
      testIds={{
        first: 'game-session-review-first',
        back: 'game-session-review-back',
        forward: 'game-session-review-forward',
        last: 'game-session-review-live',
      }}
    />
  );
}

function ReviewJumpField(props: RecordProps): JSX.Element {
  const [jump, setJump] = createSignal(
    untrack(() => String(props.record.displayedPly))
  );
  return (
    <StackHorizontal align="end" gap="sm">
      <StackVertical grow>
        <TextInput
          type="number"
          label={<Trans>Go to move number</Trans>}
          value={jump()}
          onChangeText={setJump}
          dataSet={{ testid: 'game-session-review-ply' }}
        />
      </StackVertical>
      <Button
        title={<Trans>Go</Trans>}
        icon={ChevronsRightIcon}
        variant="outline"
        intent="neutral"
        onClick={() => props.onSeek(Number(jump()))}
        dataSet={{ testid: 'game-session-review-seek' }}
      />
    </StackHorizontal>
  );
}

function RecordSelect(props: RecordProps): JSX.Element {
  const options = createMemo(() => [
    { value: 'live', label: <Trans>Current game</Trans> },
    ...props.record.earlier.map((id, index) => ({
      value: id,
      label: <Trans>Earlier game {index + 1}</Trans>,
    })),
  ]);
  return (
    <Show when={props.record.earlier.length > 0}>
      <Select
        label={<Trans>Game</Trans>}
        options={options()}
        value={props.record.selection}
        onValueChange={(value) => props.onSelectRecord(String(value))}
        dataSet={{ testid: 'game-session-history' }}
      />
    </Show>
  );
}

function turnOf(record: FrameRecord): { readonly side: string } | null {
  const mover = record.movers[record.displayedPly - 1];
  if (record.perTurn <= 1 || mover === undefined) return null;
  return { side: mover.sideLabel };
}

function ReviewingLine(props: { readonly record: FrameRecord }): JSX.Element {
  return (
    <GameTurnPill
      live
      tone={recordReviewing(props.record) ? 'warning' : 'neutral'}
      mark={
        <Show when={props.record.movers[props.record.displayedPly - 1]?.swatch}>
          {(look) => <GameSeatSwatch look={look()} />}
        </Show>
      }
      dataSet={{ testid: 'game-session-reviewing' }}
      title={
        <Show
          when={props.record.displayedPly > 0}
          fallback={<Trans>The starting position</Trans>}
        >
          <Show
            when={props.record.selection === 'live'}
            fallback={
              <Trans>
                An earlier game, after move {props.record.displayedPly}
              </Trans>
            }
          >
            <Show
              when={turnOf(props.record)}
              fallback={
                <Trans>
                  After move {props.record.displayedPly} of{' '}
                  {props.record.moves.length}
                </Trans>
              }
            >
              {(turn) => (
                <Trans>
                  Move {props.record.displayedPly} of{' '}
                  {props.record.moves.length}, {turn().side}
                </Trans>
              )}
            </Show>
          </Show>
        </Show>
      }
    />
  );
}

function ReviewHistory(props: RecordProps): JSX.Element {
  return (
    <>
      <Show when={recordPlayed(props.record)}>
        <RecordMoves {...props} onSelect={props.onSeek} />
      </Show>
      <StageDetails
        label={t`Go to move`}
        icon={ListChecksIcon}
        testId="game-session-go-to-move"
      >
        <RecordSelect {...props} />
        <ReviewJumpField {...props} />
        <FrameErrorView text={props.record.error} />
      </StageDetails>
    </>
  );
}

function gameOver(phase: Props['phase']): boolean {
  return phase === 'completed' || phase === 'cancelled';
}

function ReviewActions(props: RecordProps): JSX.Element {
  return (
    <>
      <Show
        when={!props.directBoard}
        fallback={
          <P variant="caption">
            <Trans>Tap either half of the board, or swipe it, to step.</Trans>
          </P>
        }
      >
        <RecordSteps {...props} />
      </Show>
      <CoachReviewCommands
        review={props.coachReview}
        ply={props.record.displayedPly}
        onSeek={props.onSeek}
      />
    </>
  );
}

function MovesCoach(props: RecordProps): JSX.Element {
  return (
    <Show
      when={gameOver(props.phase) ? props.coachReview : null}
      fallback={
        <ReplayPrompt
          ply={props.record.displayedPly}
          total={props.record.moves.length}
        />
      }
    >
      {(review) => (
        <CoachReviewPanel
          review={review()}
          ply={props.record.displayedPly}
          onSeek={props.onSeek}
          opened={props.record.displayedPly === 0}
        />
      )}
    </Show>
  );
}

/**
 * The moves, over the Play screen: the board at one position of the
 * record, the four steps under it, and every move beside it. It never
 * plays: closing it returns the board to the game as it stands.
 */
export function FrameMovesPlace(
  props: RecordProps & { readonly onClose: () => void }
): JSX.Element {
  return (
    <GameScreen
      screenId="game-session-stage-moves"
      title={<Trans>Moves</Trans>}
      compactInset={props.table.compactInset}
    >
      <FixedGameSession
        dataSet={{
          component: 'GameSessionContent',
          testid: 'game-session-content',
          phase: props.phase,
        }}
        notices={
          <FrameNoticesView connection={props.connection} error={props.error} />
        }
        status={<ReviewingLine record={props.record} />}
        statusSpokenOnly={gameOver(props.phase) && props.coachReview != null}
        coach={<MovesCoach {...props} />}
        primaryAction={
          <Button
            title={
              <Show
                when={gameOver(props.phase)}
                fallback={<Trans>Back to the game</Trans>}
              >
                <Trans>Back to the result</Trans>
              </Show>
            }
            icon={ArrowLeftIcon}
            variant="solid"
            flex={1}
            onClick={() => props.onClose()}
            dataSet={{ testid: 'game-session-back-to-live' }}
          />
        }
        actions={<ReviewActions {...props} />}
        history={<ReviewHistory {...props} />}
      >
        {(information) => (
          <>
            <FrameStage {...props} view="moves" information={information} />
            <FrameStatusView status={props.status} spokenOnly />
          </>
        )}
      </FixedGameSession>
    </GameScreen>
  );
}
