import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import { ActionBarIconButton } from '../action-bar-icon-button/index';
import { ActionBarLabeledControl } from '../action-bar-labeled-control/index';
import type {
  ActionBarAvatarItem,
  ActionBarIconItem,
  ActionBarItem,
  ActionBarTextAction,
} from '../action-bar-logic';
import { actionBarGlyphSize, isActionBarAvatarItem } from '../action-bar-logic';
import { Button } from '../button/index';
import { iconPixels } from '../create-icon/index';
import { IconButton, iconButtonPixels } from '../icon-button/index';
import { EllipsisIcon } from '../icons';

export type ActionBarOverflowTriggerSpec =
  | {
      variant: 'avatar';
      children: JSX.Element;
      label: string;
      dataSet?: Record<string, string> | undefined;
    }
  | undefined;

function ActionBarAvatarItemButton(props: {
  item: ActionBarAvatarItem;
  buttonSize: number;
  showInlineLabel: boolean;
  slotWidth: number;
}): JSX.Element {
  const disabled = (): boolean =>
    props.item.disabled === true || props.item.loading === true;
  const onClick = (): void => {
    props.item.onClick();
  };
  return (
    <Show
      when={props.showInlineLabel}
      fallback={
        <IconButton
          variant={props.item.plate === 'faces' ? 'faces' : 'avatar'}
          size={iconButtonPixels(props.buttonSize)}
          label={props.item.label}
          onClick={onClick}
          tooltip="hover"
          disabled={disabled()}
          dataSet={props.item.dataSet}
        >
          {props.item.children}
        </IconButton>
      }
    >
      <ActionBarLabeledControl
        caption={props.item.shortLabel ?? props.item.label}
        label={props.item.label}
        buttonSize={props.buttonSize}
        slotWidth={props.slotWidth}
        disabled={disabled()}
        onClick={onClick}
        dataSet={props.item.dataSet}
      >
        {props.item.children}
      </ActionBarLabeledControl>
    </Show>
  );
}

function EllipsisGlyph(props: { readonly buttonSize: number }): JSX.Element {
  return (
    <EllipsisIcon size={iconPixels(actionBarGlyphSize(props.buttonSize))} />
  );
}

function MoreIconButton(props: {
  readonly buttonSize: number;
  readonly onOpen: () => void;
  readonly open: boolean;
  readonly label: string;
  readonly dataSet: Record<string, string> | undefined;
}): JSX.Element {
  return (
    <IconButton
      size={iconButtonPixels(props.buttonSize)}
      onClick={props.onOpen}
      label={props.label}
      tooltip="hover"
      aria-haspopup="menu"
      aria-expanded={props.open}
      dataSet={props.dataSet}
    >
      <EllipsisGlyph buttonSize={props.buttonSize} />
    </IconButton>
  );
}

function TriggerAvatarButton(props: {
  readonly trigger: Exclude<ActionBarOverflowTriggerSpec, undefined>;
  readonly buttonSize: number;
  readonly onOpen: () => void;
  readonly open: boolean;
  readonly dataSet: Record<string, string> | undefined;
}): JSX.Element {
  return (
    <IconButton
      variant="avatar"
      size={iconButtonPixels(props.buttonSize)}
      onClick={props.onOpen}
      label={props.trigger.label}
      aria-label={props.trigger.label}
      aria-haspopup="menu"
      aria-expanded={props.open}
      tooltip="hover"
      dataSet={{ ...props.dataSet, ...props.trigger.dataSet }}
    >
      {props.trigger.children}
    </IconButton>
  );
}

/**
 * Inline building blocks for `ActionBar`: icon / avatar items, compact text
 * buttons, and the "More" overflow trigger.
 */
export function ActionBarOverflowTrigger(props: {
  buttonSize: number;
  onOpen: () => void;
  setTrigger: (el: HTMLElement) => void;
  /** Reports the trigger's box to the bar's width budget. */
  track: () => (el: HTMLElement) => void;
  open: boolean;
  overflowTrigger?: ActionBarOverflowTriggerSpec;
  showInlineLabels?: boolean | undefined;
  slotWidth?: number | undefined;
  dataSet?: Record<string, string> | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const moreLabel = (): string => t`More`;
  const slotWidth = (): number => props.slotWidth ?? props.buttonSize;
  return (
    <div
      class="box"
      {...dataAttrs({ component: 'ActionBarOverflowTrigger' })}
      ref={[props.setTrigger, props.track()]}
    >
      <Switch
        fallback={
          <MoreIconButton
            buttonSize={props.buttonSize}
            onOpen={props.onOpen}
            open={props.open}
            label={moreLabel()}
            dataSet={props.dataSet}
          />
        }
      >
        <Match when={props.overflowTrigger}>
          {(trigger) => (
            <TriggerAvatarButton
              trigger={trigger()}
              buttonSize={props.buttonSize}
              onOpen={props.onOpen}
              open={props.open}
              dataSet={props.dataSet}
            />
          )}
        </Match>
        <Match when={props.showInlineLabels === true}>
          <ActionBarLabeledControl
            caption={moreLabel()}
            label={moreLabel()}
            buttonSize={props.buttonSize}
            slotWidth={slotWidth()}
            onClick={props.onOpen}
            dataSet={props.dataSet}
          >
            <EllipsisGlyph buttonSize={props.buttonSize} />
          </ActionBarLabeledControl>
        </Match>
      </Switch>
    </div>
  );
}

function ActionBarInlineItem(props: {
  item: ActionBarItem;
  buttonSize: number;
  showInlineLabel: boolean;
  slotWidth: number;
}): JSX.Element {
  const avatarItem = (): ActionBarAvatarItem | undefined =>
    isActionBarAvatarItem(props.item) ? props.item : undefined;
  const iconItem = (): ActionBarIconItem | undefined =>
    isActionBarAvatarItem(props.item) ? undefined : props.item;
  return (
    <Show
      when={avatarItem()}
      fallback={
        <Show when={iconItem()}>
          {(icon) => (
            <ActionBarIconButton
              item={icon()}
              buttonSize={props.buttonSize}
              showInlineLabel={props.showInlineLabel}
              slotWidth={props.slotWidth}
            />
          )}
        </Show>
      }
    >
      {(avatar) => (
        <ActionBarAvatarItemButton
          item={avatar()}
          buttonSize={props.buttonSize}
          showInlineLabel={props.showInlineLabel}
          slotWidth={props.slotWidth}
        />
      )}
    </Show>
  );
}

export type ActionBarTrack = (id: string) => (el: HTMLElement) => void;

export function ActionBarIconItems(props: {
  items: readonly ActionBarItem[];
  buttonSize: number;
  showInlineLabels?: boolean | undefined;
  slotWidth?: number | undefined;
  track: ActionBarTrack;
}): JSX.Element {
  const showInlineLabels = (): boolean => props.showInlineLabels === true;
  const slotWidth = (): number => props.slotWidth ?? props.buttonSize;
  return (
    <For each={props.items}>
      {(item) => (
        <div class="box" ref={props.track(item.id)}>
          <ActionBarInlineItem
            item={item}
            buttonSize={props.buttonSize}
            showInlineLabel={showInlineLabels()}
            slotWidth={slotWidth()}
          />
        </div>
      )}
    </For>
  );
}

export function ActionBarTextItems(props: {
  actions: readonly ActionBarTextAction[];
  track: ActionBarTrack;
}): JSX.Element {
  return (
    <For each={props.actions}>
      {(action) => (
        <div class="box" ref={props.track(action.id)}>
          <Button
            title={action.label}
            onClick={action.onClick}
            intent={action.intent ?? 'neutral'}
            variant={action.variant}
            icon={action.icon}
            size="sm"
            loading={action.loading ?? false}
            disabled={action.disabled ?? false}
            dataSet={action.dataSet}
          />
        </div>
      )}
    </For>
  );
}
