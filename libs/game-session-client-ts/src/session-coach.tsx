import { t } from '@lingui/core/macro';
import { CoachLine } from '@pkgs/game-coach-client-ts/coach-line';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { FramePlaceProps } from './game-session-screen-view';
import { createRailCommands, RAIL_COACH_LINES } from './use-rail-commands';

export function SessionCoach(props: FramePlaceProps): JSX.Element {
  const mode = useLayoutMode();
  const rail = createRailCommands();
  const boardGuides = () =>
    props.boardWorkspace === true && mode() === 'compact';
  const guidance = () => {
    if (props.play.canAnswerDraw)
      return t`Accept the draw to end the game, or decline to keep playing.`;
    if (boardGuides()) return undefined;
    if (props.record?.moves.length && props.ruleReminder)
      return props.ruleReminder;
    return props.goal;
  };
  return (
    <Show
      when={props.mode === 'vs-bot' && props.viewerSide !== null && props.coach}
      fallback={
        <Show when={guidance()}>
          {(message) => (
            <CoachLine
              hushed
              about="game"
              fixedHeight
              message={message()}
              numberOfLines={2}
              dataSet={{ 'coach-hint': '' }}
            />
          )}
        </Show>
      }
    >
      {(coach) => (
        <CoachLine
          {...coach().line}
          numberOfLines={rail.inline() ? RAIL_COACH_LINES : undefined}
        />
      )}
    </Show>
  );
}

export function ReplayPrompt(props: {
  readonly ply: number;
  readonly total: number;
}): JSX.Element {
  const question = () => {
    if (props.ply === 0)
      return t`Try to predict the next move before you reveal it.`;
    if (props.ply === props.total)
      return t`Where did the game turn? Step back to that moment.`;
    return t`What changed here? Go back one step to compare.`;
  };
  return (
    <Show when={props.total > 0}>
      <CoachLine
        hushed
        fixedHeight={false}
        numberOfLines={2}
        message={question()}
      />
    </Show>
  );
}
