import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { HistoryIcon, ListIcon } from '@pkgs/ui-root-client-ts/icons';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { children, createSignal, Show } from 'solid-js';
import { GameCommandBar } from '../game-action-bar/index';
import { GameActions } from '../game-section/index';
import sidebar from './fixed-sidebar.module.css';
import styles from './fixed-stage.module.css';
import {
  createGameResultDialog,
  GameResultDialog,
  ShowResultButton,
} from './game-result-dialog';
import layoutStyles from './game-session-layout.module.css';

export type GameSessionAllMoves = {
  readonly label: JSX.Element;
  readonly onPress: () => void;
  readonly testId: string;
};

export type FixedGameSessionProps = {
  readonly children: (information: JSX.Element) => JSX.Element;
  readonly status?: JSX.Element;
  /** The coach's words already say it: `status` is for a listener only. */
  readonly statusSpokenOnly?: boolean | undefined;
  /** The coach: over the board on a phone, heading the sidebar on a wide screen. */
  readonly coach?: JSX.Element;
  readonly history?: JSX.Element;
  readonly allMoves?: GameSessionAllMoves | undefined;
  readonly primaryAction?: JSX.Element;
  readonly actions?: JSX.Element;
  readonly notices?: JSX.Element;
  readonly sheet?: JSX.Element;
  readonly sheetPrimaryAction?: JSX.Element;
  readonly sheetActions?: JSX.Element;
  readonly sheetFooter?: JSX.Element;
  readonly dismissOnBackdrop?: boolean;
  readonly dialogLabel?: string;
  readonly resultActionsWrap?: boolean;
  readonly initialResultDismissed?: boolean | undefined;
  readonly onResultDismissedChange?: ((dismissed: boolean) => void) | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

function HistoryStrip(props: FixedGameSessionProps): JSX.Element {
  return (
    <div
      class={styles['strip']}
      data-game-slot="history"
      data-component="GameStageStrip"
    >
      {props.history}
      <Show when={props.allMoves}>
        {(all) => (
          <Button
            title={all().label}
            icon={ListIcon}
            variant="ghost"
            intent="primary"
            size="sm"
            onClick={() => all().onPress()}
            dataSet={{ testid: all().testId }}
          />
        )}
      </Show>
    </div>
  );
}

type StageInformationProps = {
  source: FixedGameSessionProps;
  outcome: ReturnType<typeof createScreenSlot>;
  dialog: ReturnType<typeof createGameResultDialog>;
};

function StageInformation(props: StageInformationProps): JSX.Element {
  const { t } = useLingui();
  return (
    <div class={styles['information']} data-game-information>
      <Show when={props.source.statusSpokenOnly}>
        <div class="sr-only">{props.source.status}</div>
      </Show>
      <Show
        when={
          ('status' in props.source &&
            props.source.statusSpokenOnly !== true) ||
          (props.outcome.present() && !props.dialog.open())
        }
      >
        <div class={styles['status']} data-component="GameStageStatus">
          <ScrollView
            role="region"
            aria-label={t`Game status`}
            grow
            fill
            flushEdge={false}
            edgeInset={false}
          >
            <div class={styles['statusLine']}>
              {props.source.status}
              <Show when={props.outcome.present() && !props.dialog.open()}>
                <ShowResultButton state={props.dialog} />
              </Show>
            </div>
          </ScrollView>
        </div>
      </Show>
      <HistoryStrip {...props.source} />
    </div>
  );
}

function StageCoach(props: { readonly children?: JSX.Element }): JSX.Element {
  const coach = createScreenSlot(() => props.children);
  return (
    <Show when={coach.present()}>
      <div
        class={styles['coach']}
        data-game-slot="coach"
        data-component="GameStageCoach"
      >
        {coach.content()}
      </div>
    </Show>
  );
}

type SheetSlots = {
  readonly source: FixedGameSessionProps;
  readonly outcome: ReturnType<typeof createScreenSlot>;
  readonly dialog: ReturnType<typeof createGameResultDialog>;
  readonly primary: ReturnType<typeof createScreenSlot>;
  readonly sheetPrimary: ReturnType<typeof createScreenSlot>;
  readonly sheetActions: ReturnType<typeof createScreenSlot>;
  readonly actions: JSX.Element;
  readonly alerts: JSX.Element;
};

function FixedGameSessionSheet(props: SheetSlots): JSX.Element {
  return (
    <Show when={props.outcome.present()}>
      <GameResultDialog
        state={props.dialog}
        label={props.source.dialogLabel}
        dismissOnBackdrop={props.source.dismissOnBackdrop}
        outcome={props.outcome.content()}
        footer={props.source.sheetFooter}
        alerts={<Show when={props.dialog.open()}>{props.alerts}</Show>}
        primaryAction={
          <Show when={props.dialog.open()}>
            {props.sheetPrimary.present()
              ? props.sheetPrimary.content()
              : props.primary.present()
                ? props.primary.content()
                : undefined}
          </Show>
        }
        actions={
          <Show when={props.dialog.open()}>
            <Show
              when={'sheetActions' in props.source}
              fallback={<GameActions>{props.actions}</GameActions>}
            >
              <Show when={props.sheetActions.present()}>
                <GameActions>{props.sheetActions.content()}</GameActions>
              </Show>
            </Show>
          </Show>
        }
      />
    </Show>
  );
}

type StageControlsProps = {
  readonly open: boolean;
  readonly resultActionsWrap: boolean;
  readonly primary: ReturnType<typeof createScreenSlot>;
  readonly actions: JSX.Element;
};

function StageControls(props: StageControlsProps): JSX.Element {
  return (
    <div
      class={styles['commands']}
      data-game-slot="controls"
      data-component="GameControls"
      data-bar=""
      data-empty={props.open ? 'true' : undefined}
      data-result-two-rows={props.resultActionsWrap ? 'true' : undefined}
      aria-hidden={props.open ? 'true' : undefined}
    >
      <Show when={!props.open}>
        <GameCommandBar
          primary={
            props.primary.present() ? props.primary.content() : undefined
          }
        >
          <GameActions>{props.actions}</GameActions>
        </GameCommandBar>
      </Show>
    </div>
  );
}

/**
 * A game in play, never scrolled. On a wide screen the board takes all the
 * room it can and one sidebar beside it holds everything else: the coach,
 * the players, the status, the moves and the commands. On a phone they sit
 * over and under the board. The result is a dialog, and alerts float.
 */
export function FixedGameSession(props: FixedGameSessionProps): JSX.Element {
  const outcome = createScreenSlot(() => props.sheet);
  const dialog = createGameResultDialog(outcome.present, {
    get initialDismissed() {
      return props.initialResultDismissed;
    },
    onDismissChange: (dismissed) => props.onResultDismissedChange?.(dismissed),
  });
  const primary = createScreenSlot(() => props.primaryAction);
  const sheetPrimary = createScreenSlot(() => props.sheetPrimaryAction);
  const sheetActions = createScreenSlot(() => props.sheetActions);
  const actions = children(() => props.actions);
  const alerts = children(() => props.notices);
  return (
    <div
      class={`${styles['fixed']} ${sidebar['fixed']} ${layoutStyles['compactFixed']}`}
      data-game-fixed="true"
      {...dataAttrs({ component: 'GameSessionLayout', ...props.dataSet })}
    >
      <StageCoach>{props.coach}</StageCoach>
      <div
        class={`${styles['stage']} ${layoutStyles['compactStage']}`}
        data-game-slot="stage"
      >
        {props.children(
          <StageInformation source={props} outcome={outcome} dialog={dialog} />
        )}
      </div>
      <StageControls
        open={dialog.open()}
        resultActionsWrap={
          outcome.present() && props.resultActionsWrap === true
        }
        primary={primary}
        actions={actions()}
      />
      <FixedGameSessionSheet
        source={props}
        outcome={outcome}
        dialog={dialog}
        primary={primary}
        sheetPrimary={sheetPrimary}
        sheetActions={sheetActions}
        actions={actions()}
        alerts={alerts()}
      />
      <Show when={!dialog.open()}>
        <ToastStack
          placement="above-commands"
          dataSet={{ component: 'GameSessionNotices' }}
        >
          {alerts()}
        </ToastStack>
      </Show>
    </div>
  );
}

/** Review tools and records can be opened without resizing the playing surface. */
export function StageDetails(props: {
  label: string;
  testId: string;
  icon?: IconComponent | undefined;
  children: JSX.Element;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <Button
        title={props.label}
        icon={props.icon ?? HistoryIcon}
        size="sm"
        variant="outline"
        intent="neutral"
        aria-haspopup="dialog"
        aria-expanded={open()}
        dataSet={{ testid: props.testId }}
        onClick={() => setOpen(true)}
      />
      <ResponsiveSurface
        visible={open()}
        title={props.label}
        onClose={() => setOpen(false)}
      >
        {props.children}
      </ResponsiveSurface>
    </>
  );
}
