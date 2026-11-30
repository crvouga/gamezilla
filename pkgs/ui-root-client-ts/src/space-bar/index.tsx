/** @jsxImportSource @solidjs/web */

import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  useAppFrameGlobalStatus,
  useAppFrameNotifications,
} from '../app-frame-chrome/index';
import { BackIconButton } from '../back-icon-button/index';
import { Button } from '../button/index';
import type { IconComponent } from '../create-icon/index';
import { IconButton } from '../icon-button/index';
import {
  CircleStopIcon,
  LogOutIcon,
  Minimize2Icon,
  SettingsIcon,
  UsersIcon,
} from '../icons';
import { Paper, type PaperAccent } from '../paper/index';
import { runShellTransition } from '../shell-transition';
import { spaceDataSet } from '../space-data-set';
import type { SpaceShellChrome } from '../space-shell/index';
import { useLayoutMode } from '../use-layout-mode';
import styles from './space-bar.module.css';

export type SpaceBarProps = SpaceShellChrome & {
  /** See `SpaceShellProps.nameAs`. */
  nameAs?: 'heading' | 'context' | undefined;
  /** The space's accent: its tape and the tint of its sheet. */
  accent?: PaperAccent | undefined;
};

type BarButtonProps = {
  action: string;
  label: string;
  shortLabel: string;
  icon: IconComponent;
  destructive?: boolean;
  testId?: string | undefined;
  onPress: (() => void) | undefined;
};

/** One of the space's tools: a labeled paper key, an icon on a phone. */
function BarButton(props: BarButtonProps): JSX.Element {
  const mode = useLayoutMode();
  const dataSet = () => spaceDataSet({ action: props.action }, props.testId);
  return (
    <Show when={props.onPress} keyed>
      {(press) => (
        <Show
          when={mode() === 'wide'}
          fallback={
            <IconButton
              label={props.label}
              size={44}
              tooltip="default"
              tooltipPlacement={props.action === 'end' ? 'left' : 'bottom'}
              onClick={press}
              dataSet={dataSet()}
            >
              <props.icon
                size={24}
                color={props.destructive ? 'destructive' : 'icon'}
              />
            </IconButton>
          }
        >
          <Button
            title={props.shortLabel}
            aria-label={props.label}
            icon={props.icon}
            intent={props.destructive ? 'danger' : 'neutral'}
            variant="paper"
            onClick={press}
            dataSet={dataSet()}
          />
        </Show>
      )}
    </Show>
  );
}

function SpaceTools(props: SpaceBarProps): JSX.Element {
  const { t } = useLingui();
  return (
    <div class={styles['tools']} data-space-row="tools">
      <BarButton
        action="people"
        label={t`People in this space`}
        shortLabel={t`People`}
        icon={UsersIcon}
        onPress={props.onMembers}
        testId={props.testIds?.people}
      />
      <BarButton
        action="settings"
        label={t`Space settings`}
        shortLabel={t`Settings`}
        icon={SettingsIcon}
        onPress={props.onSettings}
        testId={props.testIds?.settings}
      />
      <BarButton
        action="minimize"
        label={t`Minimize space`}
        shortLabel={t`Minimize`}
        icon={Minimize2Icon}
        onPress={() => runShellTransition(props.onMinimize)}
        testId={props.testIds?.minimize}
      />
      <BarButton
        action="leave"
        label={t`Leave space`}
        shortLabel={t`Leave`}
        icon={LogOutIcon}
        destructive
        onPress={props.onEnd ? undefined : props.onLeave}
        testId={props.testIds?.leave}
      />
      <BarButton
        action="end"
        label={t`End space`}
        shortLabel={t`End`}
        icon={CircleStopIcon}
        destructive
        onPress={props.onEnd}
        testId={props.testIds?.end}
      />
    </div>
  );
}

function Where(props: SpaceBarProps): JSX.Element {
  const title = () => props.title ?? props.spaceName;
  const sameName = () => title() === props.spaceName;
  const titleText = () => (
    <span data-testid={sameName() ? props.testIds?.name : undefined}>
      {title()}
    </span>
  );
  return (
    <div class={styles['where']}>
      <Show
        when={props.nameAs === 'context'}
        fallback={
          <h1
            class="text textHeading truncate"
            data-testid={props.testIds?.title}
          >
            {titleText()}
          </h1>
        }
      >
        <p class="text textHeading truncate" data-testid={props.testIds?.title}>
          {titleText()}
        </p>
      </Show>
      <Show when={props.spaceName && !sameName()}>
        <p class="text textCaption truncate" data-testid={props.testIds?.name}>
          {props.spaceName}
        </p>
      </Show>
    </div>
  );
}

/**
 * `SpaceBar` -- an open space's bar. It replaces the `AppBar` while the
 * space is open (the two never stack, so the board keeps its height): back,
 * what the space is showing and the space's name, the app's status and its
 * notifications bell (an invitation is never invisible mid-game), then
 * People, Settings, Minimize and End (or Leave). It is the same paper as
 * the app bar but tinted with the space's accent and taped at its corner,
 * so a person always knows they are inside a space. Minimize shrinks the
 * space into its `LiveSpacePill` (`runShellTransition`).
 */
export function SpaceBar(props: SpaceBarProps): JSX.Element {
  const { t } = useLingui();
  const globalStatus = useAppFrameGlobalStatus();
  const notifications = useAppFrameNotifications();
  return (
    <div class={styles['frame']}>
      <Paper
        shape="bar"
        as="header"
        accent={props.accent ?? 'primary'}
        tape
        dataSet={{ component: 'SpaceBar', 'space-row': 'actions' }}
      >
        <div class={styles['context']}>
          <BackIconButton
            label={props.backLabel ?? t`Back to spaces`}
            size={44}
            onClick={() => props.onBack()}
            dataSet={spaceDataSet({ action: 'back' }, props.testIds?.back)}
          />
          <Where {...props} />
          {globalStatus()}
          {notifications()}
        </div>
        <SpaceTools {...props} />
      </Paper>
    </div>
  );
}
