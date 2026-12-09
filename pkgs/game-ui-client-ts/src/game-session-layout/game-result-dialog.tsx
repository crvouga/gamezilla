import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CrownIcon } from '@pkgs/ui-root-client-ts/icons';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import styles from './game-result-dialog.module.css';

export type GameResultDialogState = {
  readonly open: Accessor<boolean>;
  readonly close: () => void;
  readonly reopen: () => void;
};

export type GameResultDialogOptions = {
  readonly initialDismissed?: boolean | undefined;
  readonly onDismissChange?: ((dismissed: boolean) => void) | undefined;
};

export function createGameResultDialog(
  present: Accessor<boolean>,
  options?: GameResultDialogOptions
): GameResultDialogState {
  const [dismissed, setDismissed] = createSignal(
    untrack(() => options?.initialDismissed === true)
  );
  const update = (next: boolean) => {
    setDismissed(next);
    options?.onDismissChange?.(next);
  };
  createEffect(present, (now, previous) => {
    if (previous !== undefined && !now) update(false);
  });
  return {
    open: () => present() && !dismissed(),
    close: () => update(true),
    reopen: () => update(false),
  };
}

/**
 * `GameResultDialog` -- how a game ended, as a dialog over the final board
 * (centred in the screen at every width): the outcome card and what to do next
 * together, so the end of a game is an event and never a strip squeezed in
 * beside the board. Closing it shows the whole final position; the
 * commands return to the bar and `Show result` opens it again. The board
 * under it never moves.
 */
export function GameResultDialog(props: {
  readonly state: GameResultDialogState;
  /** Accessible dialog label. Defaults to localized "Game over". */
  readonly label?: string | undefined;
  /** Whether clicking the dimmed backdrop dismisses the dialog. */
  readonly dismissOnBackdrop?: boolean | undefined;
  /** The outcome card (`GameResultCard`). */
  readonly outcome: JSX.Element;
  /** The session's alerts (a refused rematch), as toasts over the dialog. */
  readonly alerts?: JSX.Element | undefined;
  /** Promoted high-intent primary CTA above secondary actions. */
  readonly primaryAction?: JSX.Element | undefined;
  /** The next actions, moved here from the bar while the dialog is open. */
  readonly actions: JSX.Element;
  /** Quieter ways on (other options, ratings), under the commands. */
  readonly footer?: JSX.Element | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <ResponsiveSurface
      visible={props.state.open()}
      onClose={() => props.state.close()}
      label={props.label ?? t`Game over`}
      presentation="modal"
      size="small"
      cues={{ close: 'modal-close' }}
      dismissOnBackdrop={props.dismissOnBackdrop}
      closeDataSet={{ testid: 'game-result-close' }}
      dataSet={{ component: 'GameResultDialog' }}
    >
      <div class={styles['body']}>
        {props.outcome}
        <ToastStack placement="dialog">{props.alerts}</ToastStack>
        <div class={styles['primary']}>{props.primaryAction}</div>
        <div class={styles['actions']}>{props.actions}</div>
        <div class={styles['footer']}>{props.footer}</div>
      </div>
    </ResponsiveSurface>
  );
}

/** The way back to the outcome once its dialog is closed. */
export function ShowResultButton(props: {
  readonly state: GameResultDialogState;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <span {...dataAttrs({ component: 'GameShowResult' })}>
      <Button
        title={t`Show result`}
        icon={CrownIcon}
        size="sm"
        variant="ghost"
        onClick={() => props.state.reopen()}
        dataSet={{ testid: 'game-show-result' }}
      />
    </span>
  );
}
