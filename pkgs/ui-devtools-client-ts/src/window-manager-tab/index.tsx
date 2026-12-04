import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { windowPanels } from '@pkgs/ui-devtools-shared-ts/window-layout';
import {
  WINDOW_TAB_KEYSHORTCUTS,
  windowFlatTabKeyCommand,
  windowTabKeyCommand,
} from '@pkgs/ui-devtools-shared-ts/window-layout-keyboard';
import { iconPixels } from '@pkgs/ui-root-client-ts/create-icon';
import { XIcon } from '@pkgs/ui-root-client-ts/icons';
import { componentId, dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createEffect, Show, untrack } from 'solid-js';
import styles from '../tab-strip/tab-strip.module.css';
import {
  useWindowManager,
  type WindowManagerApi,
} from '../window-manager-context';
import type { WindowPanel } from '../window-manager-types';

export const WINDOW_TAB_HEIGHT = 30;

export type WindowManagerTabProps = {
  readonly panel: WindowPanel;
  readonly windowId: string;
  /** The panel is the one its window shows. */
  readonly active: boolean;
  /** The window is the focused one. */
  readonly focused: boolean;
};

function shellClass(active: boolean): string {
  return [
    styles['shell'],
    'box relative shrink-0 flex-row items-center rounded-tl-lg rounded-tr-lg border border-solid border-b-transparent select-none',
    active ? 'border-outline bg-background z-1' : 'border-transparent z-0',
    active ? styles['shellActive'] : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function onTabKeyDown(
  event: KeyboardEvent,
  api: WindowManagerApi,
  panel: WindowPanel
): void {
  if (event.key === 'Escape' && api.drag.state() !== null) {
    api.drag.cancel();
    return;
  }
  const layout = api.layout();
  let command = api.compact()
    ? windowFlatTabKeyCommand(windowPanels(layout), panel.id, event)
    : windowTabKeyCommand(layout, panel.id, event);
  if (event.key === 'Delete' && panel.closable !== false)
    command = { type: 'close', panel: panel.id };
  if (command !== null) {
    event.preventDefault();
    api.dispatch(command, { focus: true });
    return;
  }
  if (event.key !== 'ArrowDown' || event.altKey) return;
  event.preventDefault();
  api.focusPanel(panel.id);
}

function createKeepInView(
  active: () => boolean
): (element: HTMLElement) => void {
  let shell: HTMLElement | undefined;
  createEffect(active, (isActive) => {
    if (isActive)
      shell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  return (element) => {
    shell = element;
  };
}

function WindowManagerTabLabel(props: {
  readonly active: boolean;
  readonly title: string;
}): JSX.Element {
  return (
    <span
      class={[
        'text line-clamp-1 shrink pointer-events-none',
        {
          'textLabel text-text': props.active,
          'textBody text-text-secondary': !props.active,
        },
      ]}
    >
      {props.title}
    </span>
  );
}

function WindowManagerTabButton(props: {
  readonly panel: WindowPanel;
  readonly windowId: string;
  readonly active: boolean;
}): JSX.Element {
  const api = useWindowManager();
  const title = (): string => props.panel.title;
  const Icon = dynamic(() => props.panel.icon);
  return (
    <SdkButton
      ref={(element) =>
        api.registerTab(
          untrack(() => props.panel.id),
          element
        )
      }
      class={[
        'clickable flex-1 min-w-0 flex-row items-center gap-2 pl-3 rounded-tl-lg rounded-tr-lg overflow-hidden bg-transparent',
        { clickableTint: !props.active },
      ]}
      data-component={componentId('WindowManagerTab')}
      {...dataAttrs({
        'window-part': 'tab',
        'panel-id': props.panel.id,
        'window-id': props.windowId,
      })}
      type="button"
      style={{
        height: `${WINDOW_TAB_HEIGHT - 2}px`,
        'padding-right': `${props.panel.closable !== false ? 2 : 10}px`,
      }}
      id={api.tabId(props.panel.id)}
      role="tab"
      aria-selected={props.active ? 'true' : 'false'}
      aria-controls={api.panelId(props.panel.id)}
      aria-describedby={api.hintId}
      aria-keyshortcuts={WINDOW_TAB_KEYSHORTCUTS}
      tabindex={props.active ? 0 : -1}
      onClick={() => {
        if (api.drag.consumeClick()) return;
        api.dispatch({ type: 'select', panel: props.panel.id });
      }}
      onKeyDown={(event) => onTabKeyDown(event, api, props.panel)}
    >
      <Show when={props.panel.icon}>
        <Icon
          size={iconPixels(14)}
          color={props.active ? 'tabIconSelected' : 'tabIconDefault'}
        />
      </Show>
      <WindowManagerTabLabel active={props.active} title={title()} />
    </SdkButton>
  );
}

function WindowManagerTabClose(props: {
  readonly panel: WindowPanel;
}): JSX.Element {
  const { t } = useLingui();
  const api = useWindowManager();
  const title = (): string => props.panel.title;
  return (
    <SdkButton
      class={`clickable clickableTint rounded-sm items-center justify-center shrink-0 w-6 h-6 ${styles['close'] ?? ''}`}
      data-component={componentId('WindowManagerTabClose')}
      {...dataAttrs({ 'window-part': 'close', 'panel-id': props.panel.id })}
      type="button"
      aria-label={t`Close ${title()}`}
      tabindex={-1}
      onClick={() => api.dispatch({ type: 'close', panel: props.panel.id })}
    >
      <XIcon size="xs" tone="secondary" />
    </SdkButton>
  );
}

/** A tab in a window's tab bar. Renders inside a `WindowManager`. */
export function WindowManagerTab(props: WindowManagerTabProps): JSX.Element {
  const api = useWindowManager();
  const closable = (): boolean => props.panel.closable !== false;
  const dragging = (): boolean => api.drag.state()?.panel === props.panel.id;
  const setShell = createKeepInView(() => props.active);
  return (
    <div
      ref={setShell}
      class={[shellClass(props.active), { 'touch-none': !api.compact() }]}
      data-component={componentId('WindowManagerTabShell')}
      style={{
        height: `${WINDOW_TAB_HEIGHT}px`,
        'max-width': '200px',
        'padding-right': closable() ? '2px' : '0',
        opacity: dragging() ? 0.4 : 1,
      }}
      onPointerDown={(event) => api.drag.down(props.panel.id, event)}
    >
      <Show when={props.active && props.focused}>
        <div
          class="box absolute left-0 right-0 top-0 bg-tint rounded-tl-lg rounded-tr-lg pointer-events-none"
          style={{ height: '2px' }}
          aria-hidden="true"
        />
      </Show>
      <WindowManagerTabButton
        panel={props.panel}
        windowId={props.windowId}
        active={props.active}
      />
      <Show when={closable()}>
        <WindowManagerTabClose panel={props.panel} />
      </Show>
    </div>
  );
}
