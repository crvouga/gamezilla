import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { Show } from 'solid-js';
import { Badge } from '../badge/index';
import { ChevronRightIcon, CircleCheckIcon } from '../icons';
import { useConfirmNavigation } from '../pending-navigation';
import { useUiCue } from '../theme-context/index';

export type MainMenuItem = {
  key: string;
  title: JSX.Element | string;
  caption?: JSX.Element | string | undefined;
  meta?: JSX.Element | string | undefined;
  metaPlacement?: 'title' | 'above' | undefined;
  leading?: JSX.Element | undefined;
  trailing?: JSX.Element | undefined;
  selected?: boolean | undefined;
  disabled?: boolean | undefined;
  emphasis?: 'primary' | 'quiet' | undefined;
  onClick?: (() => void) | undefined;
  dataSet?: ComponentDataSet | undefined;
};

function DefaultTrailing(props: {
  selected: boolean;
  primary: boolean;
}): JSX.Element {
  return (
    <div class="box flex-row items-center gap-2">
      <Show when={props.selected}>
        <CircleCheckIcon size="md" tone="tint" />
      </Show>
      <ChevronRightIcon size="md" color={props.primary ? 'tint' : 'icon'} />
    </div>
  );
}

function ItemTrailing(props: {
  item: MainMenuItem;
  interactive: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.item.trailing !== undefined}
      fallback={
        <Show when={props.interactive}>
          <DefaultTrailing
            selected={props.item.selected === true}
            primary={props.item.emphasis === 'primary'}
          />
        </Show>
      }
    >
      {props.item.trailing}
    </Show>
  );
}

function ItemMeta(props: { item: MainMenuItem }): JSX.Element {
  return (
    <Badge
      intent={props.item.emphasis === 'primary' ? 'brand' : 'neutral'}
      size="md"
      label={props.item.meta}
    />
  );
}

function itemMetaAbove(item: MainMenuItem): boolean {
  return item.metaPlacement === 'above' && item.meta !== undefined;
}

function itemCaptionInTrailing(item: MainMenuItem): boolean {
  return item.disabled === true && item.caption !== undefined;
}

function ItemTextColumn(props: { item: MainMenuItem }): JSX.Element {
  return (
    <div class="box flex-1 min-w-0 items-start">
      <Show when={itemMetaAbove(props.item)}>
        <div class="box pb-1">
          <ItemMeta item={props.item} />
        </div>
      </Show>
      <div class="box flex-row flex-wrap items-center gap-2 min-w-0 max-w-full">
        <p class="text textLabel line-clamp-1 min-w-0 max-w-full">
          {props.item.title}
        </p>
        <Show
          when={props.item.meta !== undefined && !itemMetaAbove(props.item)}
        >
          <ItemMeta item={props.item} />
        </Show>
      </div>
      <Show
        when={
          props.item.caption !== undefined && !itemCaptionInTrailing(props.item)
        }
      >
        <p
          class={[
            'text textCaption max-w-full',
            {
              'line-clamp-1': props.item.emphasis === 'quiet',
              'line-clamp-2': props.item.emphasis !== 'quiet',
            },
          ]}
        >
          {props.item.caption}
        </p>
      </Show>
    </div>
  );
}

function ItemBody(props: {
  item: MainMenuItem;
  interactive: boolean;
}): JSX.Element {
  const disabled = (): boolean => props.item.disabled === true;
  return (
    <div
      class={[
        'box flex-row items-stretch pl-4 min-h-14',
        {
          'opacity-disabled': disabled(),
        },
      ]}
      data-emphasis={props.item.emphasis}
    >
      <Show when={props.item.leading}>
        <div class="box items-center justify-center shrink-0 py-2 pr-3">
          {props.item.leading}
        </div>
      </Show>
      <div class="panelRule box flex-1 min-w-0 flex-row items-center gap-3 py-3 pr-4">
        <ItemTextColumn item={props.item} />
        <Show
          when={itemCaptionInTrailing(props.item)}
          fallback={
            <ItemTrailing item={props.item} interactive={props.interactive} />
          }
        >
          <p class="text textCaption line-clamp-1 shrink max-w-9/20">
            {props.item.caption}
          </p>
        </Show>
      </div>
    </div>
  );
}

function TileBody(props: {
  item: MainMenuItem;
  interactive: boolean;
}): JSX.Element {
  return (
    <div
      class={[
        'box gap-3 p-4 h-full',
        { 'opacity-disabled': props.item.disabled === true },
      ]}
      data-emphasis={props.item.emphasis}
    >
      <div class="box flex-row items-start justify-between gap-3">
        <Show when={props.item.leading}>
          <div class="box shrink-0">{props.item.leading}</div>
        </Show>
        <ItemTrailing item={props.item} interactive={props.interactive} />
      </div>
      <div class="box gap-1 min-w-0 items-start">
        <div class="box flex-row flex-wrap items-center gap-2 min-w-0 max-w-full">
          <p class="text textLabel line-clamp-1 min-w-0 max-w-full">
            {props.item.title}
          </p>
          <Show when={props.item.meta !== undefined}>
            <ItemMeta item={props.item} />
          </Show>
        </div>
        <Show when={props.item.caption !== undefined}>
          <p class="text textCaption line-clamp-2 max-w-full">
            {props.item.caption}
          </p>
        </Show>
      </div>
    </div>
  );
}

function Body(props: {
  item: MainMenuItem;
  interactive: boolean;
  layout: 'row' | 'tile';
}): JSX.Element {
  return (
    <Show
      when={props.layout === 'tile'}
      fallback={<ItemBody item={props.item} interactive={props.interactive} />}
    >
      <TileBody item={props.item} interactive={props.interactive} />
    </Show>
  );
}

/**
 * One row of `MainMenuScreen`: an optional leading picture (`leading`),
 * title with an optional short fact beside it (`meta`), optional caption,
 * and a trailing
 * chevron / selection check. Same anatomy as `MenuRow` (16px insets, 20px
 * secondary chevron, 150ms hover / press tint, focus ring inside the panel),
 * a little taller and with a `textLabel` title because each row is a
 * destination; the screen's panel owns the surface. The title is one line
 * and the caption two, each ending in an ellipsis. A disabled row fades to
 * the disabled opacity and moves its caption to the trailing edge.
 */
export function MainMenuItemRow(props: {
  item: MainMenuItem;
  /** `tile`: one card of a wide tile grid, read top to bottom. */
  layout?: 'row' | 'tile' | undefined;
}): JSX.Element {
  const confirmNavigation = useConfirmNavigation();
  const cue = useUiCue();
  const interactive = (): boolean =>
    props.item.onClick !== undefined && props.item.disabled !== true;
  return (
    <Show
      when={props.item.onClick}
      fallback={
        <div
          class="box"
          {...dataAttrs({ component: 'MainMenuItem', ...props.item.dataSet })}
        >
          <Body
            item={props.item}
            interactive={false}
            layout={props.layout ?? 'row'}
          />
        </div>
      }
    >
      {(onClick) => (
        <SdkButton
          class="clickable clickableTint items-stretch"
          {...dataAttrs({ component: 'MainMenuItem', ...props.item.dataSet })}
          type="button"
          onClick={() => {
            cue('forward');
            confirmNavigation(() => onClick()());
          }}
          disabled={props.item.disabled === true}
          aria-pressed={props.item.selected === true ? 'true' : undefined}
        >
          <Body
            item={props.item}
            interactive={interactive()}
            layout={props.layout ?? 'row'}
          />
        </SdkButton>
      )}
    </Show>
  );
}
