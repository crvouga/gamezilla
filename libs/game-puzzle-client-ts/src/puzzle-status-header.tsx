import type { PuzzleStatusKind } from '@libs/game-puzzle-shared-ts/status-kind';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { ColorTone } from '@pkgs/ui-root-client-ts/types';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { PuzzleStatusIcon } from './puzzle-status-icons';

function statusLabel(kind: PuzzleStatusKind): JSX.Element | null {
  switch (kind) {
    case 'loading':
      return <Trans>Loading puzzle…</Trans>;
    case 'empty':
      return <Trans>No puzzles left</Trans>;
    case 'offline':
      return <Trans>Offline</Trans>;
    case 'limited':
      return <Trans>Daily limit reached</Trans>;
    case 'waiting':
      return <Trans>Waiting for the host</Trans>;
    case 'started':
      return <Trans>Started</Trans>;
    case 'failed':
      return <Trans>Failed</Trans>;
    case 'skipped':
      return <Trans>Skipped</Trans>;
    case 'solved':
      return <Trans>Solved</Trans>;
    default:
      return null;
  }
}

function yourTurnLabel(side: string, correct: boolean): JSX.Element {
  return correct ? (
    <Trans>Correct · {side} to move</Trans>
  ) : (
    <Trans>{side} to move</Trans>
  );
}

export type PuzzleStatusHeaderProps = {
  kind: PuzzleStatusKind;
  /** A revealed attempt teaches the line rather than reporting a wrong move. */
  solutionShown?: boolean | undefined;
  /**
   * The solver's side, as the game names it: the `started` label becomes
   * the §5 "your turn" prompt.
   */
  solverSide?: string | null;
  /**
   * The solver's last move was right and the line goes on: the turn pill
   * says so in the success colour instead of the plain accent.
   */
  correct?: boolean | undefined;
  /**
   * Solved only after a wrong move: the line leads with that, in the
   * failed mark, never a plain "Solved" over a failed attempt.
   */
  solvedLate?: boolean | undefined;
  /**
   * A wrong move with Retry still open: the line says what happened, not
   * that the attempt is over ("Failed" waits for the result).
   */
  retryOpen?: boolean | undefined;
  /** Right-aligned slot, e.g. the puzzle clock. */
  trailing?: JSX.Element;
};

function shownKind(props: PuzzleStatusHeaderProps): PuzzleStatusKind {
  return props.solvedLate === true && props.kind === 'solved'
    ? 'failed'
    : props.kind;
}

function statusTone(props: PuzzleStatusHeaderProps): ColorTone | undefined {
  if (props.solutionShown) return undefined;
  const kind = shownKind(props);
  if (kind === 'solved') return 'success';
  return kind === 'failed' ? 'destructive' : undefined;
}

/**
 * The status line's headline: whose move it is, or how the attempt stands.
 * A solve is said in the success colour and a miss in the destructive one,
 * each with its mark, so the outcome reads before the words do.
 */
export function PuzzleStatusHeader(
  props: PuzzleStatusHeaderProps
): JSX.Element {
  return (
    <StackHorizontal
      align="center"
      justify="between"
      wrap
      gap="sm"
      self="stretch"
      paddingBottom="xs"
      testId="chess-puzzle-status-row"
    >
      <StackHorizontal align="center" gap="sm" shrink>
        <Show when={!props.solutionShown}>
          <PuzzleStatusIcon kind={shownKind(props)} />
        </Show>
        <P
          variant="bodyBold"
          lines={3}
          tone={statusTone(props)}
          testId="chess-puzzle-status-label"
        >
          <Show
            when={
              !props.solutionShown && props.kind === 'started'
                ? props.solverSide
                : null
            }
            fallback={
              props.solutionShown ? (
                <Trans>Solution shown</Trans>
              ) : props.retryOpen === true && props.kind === 'failed' ? (
                <Trans>Wrong move</Trans>
              ) : (
                statusLabel(shownKind(props))
              )
            }
          >
            {(side) => (
              <Text
                variant="bodyBold"
                tone={props.correct === true ? 'success' : undefined}
                testId="chess-puzzle-your-move"
                dataSet={{ correct: String(props.correct === true) }}
              >
                {yourTurnLabel(side(), props.correct === true)}
              </Text>
            )}
          </Show>
        </P>
      </StackHorizontal>
      <StackHorizontal align="center" gap="sm">
        {props.trailing}
      </StackHorizontal>
    </StackHorizontal>
  );
}
