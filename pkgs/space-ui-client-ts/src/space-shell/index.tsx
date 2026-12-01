import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { type BarAccent, BarSurface } from '@pkgs/ui-root-client-ts/app-bar';
import {
  runShellTransition,
  useAppFrameGlobalStatus,
  useAppFrameNotifications,
} from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import {
  ChevronLeftIcon,
  CircleStopIcon,
  LogOutIcon,
  Minimize2Icon,
  SettingsIcon,
  UsersIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { spaceDataSet } from '../space-data-set';
import type { SpacePersonCapability } from '../space-person-actions';
import type { SpaceRole } from '../space-types';
import barStyles from './space-shell.module.css';
import styles from './space-shell.module.css';

export type SpaceShellTestIds = {
  back?: string | undefined;
  title?: string | undefined;
  name?: string | undefined;
  people?: string | undefined;
  settings?: string | undefined;
  leave?: string | undefined;
  end?: string | undefined;
  minimize?: string | undefined;
};

export type SpaceShellChrome = {
  /** The space's name: the title of a screen that names nothing itself. */
  spaceName: string;
  /**
   * What this screen is, in row 1: `Choose game`, `Chess`, `Game history`.
   * It changes with the screen; the space's name stands in when unset.
   */
  title?: string | undefined;
  onBack: () => void;
  /**
   * What back says it goes to; "Back to spaces" by default. A stage that
   * goes back inside the space names that place instead (`Back to Chess`).
   */
  backLabel?: string | undefined;
  onMembers: () => void;
  onSettings?: (() => void) | undefined;
  onLeave?: (() => void) | undefined;
  onEnd?: (() => void) | undefined;
  onMinimize: () => void;
  /**
   * Under row 1: a refused change, the host gone offline. Rendered once;
   * nothing shows while it renders nothing.
   */
  notice?: JSX.Element | undefined;
  testIds?: SpaceShellTestIds | undefined;
};

export type SpaceScreenChrome = SpaceShellChrome & {
  /**
   * A space action was chosen on a person (`SpacePersonActionId`:
   * `readyUp`, `removeFromSpace`, `inviteFriend`, …).
   */
  onPersonAction: (personId: string, action: string) => void;
  /** The optional person actions the product can carry out; none by default. */
  personCapabilities?: readonly SpacePersonCapability[] | undefined;
};

export type SpaceShellProps = SpaceShellChrome & {
  /** The viewer's role in the space. */
  role: SpaceRole;
  /** Row 2: what the space is doing now. */
  children: JSX.Element;
  /**
   * `heading` (default): the title is the screen's `h1`. `context`: the
   * screen in the stage brings its own heading (one not yet on a
   * template), so the title is plain text beside back and never the first
   * heading on the page.
   */
  nameAs?: 'heading' | 'context' | undefined;
  /**
   * `scroll` (default): the stage scrolls on its own when its content is
   * taller than the room left (choices, history, settings pages). `fixed`:
   * the content owns the room (a board over an action bar) and nothing
   * scrolls.
   */
  stage?: 'scroll' | 'fixed' | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * An open space: its `SpaceBar` (in place of the app bar) over a
 * scrollable page or a fixed game stage. The whole shell carries the
 * `live-space` transition name, so minimizing shrinks it into the pill.
 */
export function SpaceShell(props: SpaceShellProps): JSX.Element {
  const mode = useLayoutMode();
  return (
    <div
      class={styles['shell']}
      data-role={props.role}
      data-layout={mode()}
      {...dataAttrs({ component: 'SpaceShell', ...props.dataSet })}
    >
      <SpaceBar {...props} />
      <ToastStack dataSet={{ component: 'SpaceNotice' }}>
        {props.notice}
      </ToastStack>
      <main
        class={styles['stage']}
        data-space-row="stage"
        data-scroll={props.stage ?? 'scroll'}
      >
        {props.children}
      </main>
    </div>
  );
}

export type SpaceBarProps = SpaceShellChrome & {
  /** See `SpaceShellProps.nameAs`. */
  nameAs?: 'heading' | 'context' | undefined;
  /** The space's accent: the tint of its sheet. */
  accent?: BarAccent | undefined;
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
              size="lg"
              tooltip="default"
              tooltipPlacement="left"
              onClick={press}
              dataSet={dataSet()}
            >
              <props.icon
                size="lg"
                color={props.destructive ? 'destructive' : 'icon'}
              />
            </IconButton>
          }
        >
          <Button
            title={props.shortLabel}
            aria-label={props.label}
            size="sm"
            icon={props.icon}
            intent={props.destructive ? 'danger' : 'neutral'}
            variant={props.destructive ? 'outline' : 'solid'}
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
    <div class={barStyles['spaceBarTools']} data-space-row="tools">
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
    <div class={barStyles['spaceBarWhere']}>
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
 * space is open (the two never stack, so the board keeps its height): back
 * and its notifications bell (an invitation is never invisible mid-game),
 * the app's status after them so its reserved slot never opens a gap between
 * the two, then People, Settings, Minimize and End (or Leave). It is the app bar's
 * plastic, but the lighter raised plate washed with the space's accent, so
 * a person always knows they are inside a space. Minimize shrinks the
 * space into its `LiveSpacePill` (`runShellTransition`). It draws no
 * title: the stage below says what the space is showing. The heading and
 * the space's name stay for assistive technology.
 */
export function SpaceBar(props: SpaceBarProps): JSX.Element {
  const { t } = useLingui();
  const globalStatus = useAppFrameGlobalStatus();
  const notifications = useAppFrameNotifications();
  return (
    <div class={barStyles['spaceBarFrame']}>
      <BarSurface
        shape="bar"
        as="header"
        accent={props.accent ?? 'primary'}
        dataSet={{ component: 'SpaceBar', 'space-row': 'actions' }}
      >
        <div class={barStyles['spaceBarContext']}>
          <BarButton
            action="back"
            label={props.backLabel ?? t`Back to spaces`}
            shortLabel={t`Back`}
            icon={ChevronLeftIcon}
            onPress={() => props.onBack()}
            testId={props.testIds?.back}
          />
          <Where {...props} />
          {notifications()}
          {globalStatus()}
        </div>
        <SpaceTools {...props} />
      </BarSurface>
    </div>
  );
}
