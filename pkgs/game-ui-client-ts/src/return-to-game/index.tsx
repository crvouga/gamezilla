import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { PlayIcon } from '@pkgs/ui-root-client-ts/icons';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentId } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type ReturnToGamePlacement = 'dock' | 'inline';

export type ReturnToGameProps = {
  /** What is waiting, in a few words ("Your game session is under way"). */
  title: JSX.Element;
  /** The player pictured beside a daily match. */
  leading?: JSX.Element;
  /** Whose turn it is in a daily match. */
  turn?: JSX.Element;
  caption?: JSX.Element | undefined;
  /** The one command, named by where it leads ("Return to the game session"). */
  action: JSX.Element;
  onReturn: () => void;
  /** `dock` (default) above the tab bar; `inline` in place of a command. */
  placement?: ReturnToGamePlacement | undefined;
  /** Rendered as `data-kind`: which game waits, for whoever reads the screen. */
  kind?: string | undefined;
  /** Rendered as `data-testid`; the command is `<testId>-go`. */
  testId?: string | undefined;
};

/**
 * `ReturnToGame` — the way back to a game the person left unfinished, one
 * step from wherever they are: what waits, and one command that goes there.
 *
 * - `dock`: a bar above the tab bar, like the miniplayer it sits beside:
 *   edge to edge on compact, its words over a full-width command, and on
 *   wide card-shaped, the command beside the words;
 * - `inline`: a card in a screen, in place of a command the unfinished
 *   game keeps the person from (such as seeking an opponent); its command
 *   runs the card's full width.
 *
 * @example
 * ```tsx
 * <ReturnToGame
 *   title={t`Your game is under way`}
 *   caption={t`Chess · Robin's space`}
 *   action={t`Return to your game`}
 *   onReturn={open}
 * />
 * ```
 */
function commandDataSet(
  testId: string | undefined
): ComponentDataSet | undefined {
  return testId === undefined ? undefined : { testid: `${testId}-go` };
}

export function ReturnToGame(props: ReturnToGameProps): JSX.Element {
  const mode = useLayoutMode();
  const inline = (): boolean => props.placement === 'inline';
  const row = (): boolean => !inline() && mode() === 'wide';
  const command = (): JSX.Element => (
    <Button
      title={props.action}
      onClick={() => props.onReturn()}
      startIcon={<PlayIcon size="sm" />}
      intent="primary"
      variant="solid"
      size={row() ? 'sm' : inline() ? 'lg' : 'md'}
      fullWidth={!row()}
      dataSet={commandDataSet(props.testId)}
    />
  );
  return (
    <div
      class={[
        'box w-full self-stretch bg-surface border border-border gap-ui-md p-ui-md',
        {
          'flex-row items-center min-h-18': row(),
          'flex-col items-stretch': !row(),
          'rounded-card': inline() || mode() === 'wide',
          'rounded-none': !inline() && mode() !== 'wide',
        },
      ]}
      role="region"
      aria-live="polite"
      data-testid={props.testId}
      data-kind={props.kind}
      data-placement={inline() ? 'inline' : 'dock'}
      data-layout={mode()}
      data-component={componentId('ReturnToGame')}
    >
      <div class="box flex-row items-center gap-ui-md grow shrink min-w-0">
        {props.leading}
        <div class="box flex-col grow shrink min-w-0">
          <Show when={props.turn}>
            {(turn) => <Badge size="sm" intent="neutral" label={turn()} />}
          </Show>
          <P variant="bodyBold" lines={2}>
            {props.title}
          </P>
          <Show when={props.caption}>
            {(caption) => (
              <P variant="caption" tone="secondary">
                {caption()}
              </P>
            )}
          </Show>
        </div>
      </div>
      {command()}
    </div>
  );
}
