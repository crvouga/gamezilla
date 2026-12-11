import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import {
  isRegretted,
  type MoveGrade,
} from '@pkgs/turn-game-shared-ts/game-coach';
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
  'message' | 'contextKey' | 'speaker' | 'speak' | 'mood' | 'numberOfLines'
> & {
  /** The move it talks about; `null` keeps the line's room while there is none. */
  readonly move?: CoachLineMove | null | undefined;
  /** The coach is still thinking. */
  readonly thinking?: boolean | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

const PORTRAIT = 80;

const PLEASING: ReadonlySet<MoveGrade> = new Set<MoveGrade>([
  'brilliant',
  'great',
  'best',
  'excellent',
]);

function gradeMood(grade: MoveGrade): SpeakingAvatarProps['mood'] {
  if (PLEASING.has(grade)) return 'pleased';
  return isRegretted(grade) ? 'concerned' : 'calm';
}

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
 * move it is talking about with how good it was.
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
        mood={props.move ? gradeMood(props.move.grade) : props.mood}
        numberOfLines={props.numberOfLines}
        dataSet={{ testid: 'coach-line', ...props.dataSet }}
        header={
          props.move === undefined ? undefined : (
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
