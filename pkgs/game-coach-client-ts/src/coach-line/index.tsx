import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { MoveGrade } from '@pkgs/turn-game-shared-ts/game-coach';
import {
  SpeakingAvatar,
  type SpeakingAvatarProps,
} from '@pkgs/ui-root-client-ts/speaking-avatar';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { MoveGradeMark, useMoveGradeLabel } from '../move-grade/index';
import styles from './coach-line.module.css';

export type CoachLineMove = {
  readonly label: string;
  readonly grade: MoveGrade;
  readonly score?: string | undefined;
};

export type CoachLineProps = Pick<
  SpeakingAvatarProps,
  | 'message'
  | 'contextKey'
  | 'speaker'
  | 'speak'
  | 'mood'
  | 'hushed'
  | 'numberOfLines'
  | 'fixedHeight'
> & {
  /** The move it talks about; its line keeps its room while there is none. */
  readonly move?: CoachLineMove | null | undefined;
  /** The coach is still thinking. */
  readonly thinking?: boolean | undefined;
  /**
   * What it talks about: one move (default), whose line it holds, or the
   * whole game, which holds no move line and shows every word.
   */
  readonly about?: 'move' | 'game' | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

const PORTRAIT = 80;

const GRADE_MOODS: Readonly<Record<MoveGrade, SpeakingAvatarProps['mood']>> = {
  brilliant: 'delighted',
  great: 'delighted',
  best: 'pleased',
  excellent: 'pleased',
  good: 'calm',
  book: 'calm',
  forced: 'calm',
  inaccuracy: 'curious',
  mistake: 'concerned',
  miss: 'concerned',
  blunder: 'alarmed',
};

function CoachLineHeader(props: { readonly move: CoachLineMove }): JSX.Element {
  const label = useMoveGradeLabel();
  return (
    <>
      <MoveGradeMark grade={props.move.grade} />
      <P variant="label">
        <Trans>
          {props.move.label} · {label(props.move.grade)}
        </Trans>
      </P>
      <Show when={props.move.score}>
        {(score) => <span class={styles['score']}>{score()}</span>}
      </Show>
    </>
  );
}

/**
 * The coach beside a board: its portrait, what it says, and over that the
 * move it is talking about with how good it was. It keeps its height as its
 * words and move change (`fixedHeight`, the move's line always held), so the
 * board under it never moves.
 *
 * @example
 * ```tsx
 * <CoachLine message="That wins the knight for free." move={{ label: 'Nxe5', grade: 'best', score: '+3.1' }} />
 * ```
 */
export function CoachLine(props: CoachLineProps): JSX.Element {
  return (
    <div class={styles['line']} data-component="CoachLine">
      <SpeakingAvatar
        message={props.message}
        contextKey={props.contextKey}
        speaker={props.speaker}
        speak={props.speak}
        bubbleResolving={props.thinking}
        avatarSize={PORTRAIT}
        mood={
          props.mood ?? (props.move ? GRADE_MOODS[props.move.grade] : undefined)
        }
        hushed={props.hushed}
        numberOfLines={props.numberOfLines}
        fixedHeight={props.fixedHeight ?? props.about !== 'game'}
        dataSet={{ testid: 'coach-line', ...props.dataSet }}
        header={
          props.about === 'game' ? undefined : (
            <div class={styles['header']}>
              <Show when={props.move}>
                {(move) => <CoachLineHeader move={move()} />}
              </Show>
            </div>
          )
        }
      />
    </div>
  );
}
