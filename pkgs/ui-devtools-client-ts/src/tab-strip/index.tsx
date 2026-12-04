import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { PlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { useDocumentShortcuts } from '@pkgs/ui-root-client-ts/use-document-shortcuts';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { Tabs, TabsList } from '@ui-sdk/solid/tabs';
import {
  createEffect,
  createUniqueId,
  For,
  onSettled,
  Show,
  untrack,
} from 'solid-js';
import { handleTabStripKeyDown } from '../tab-strip-keyboard';
import { TAB_MIN_HEIGHT, TabStripTab } from '../tab-strip-tab/index';
import type { TabStripItem } from '../tab-strip-types';

export type TabStripProps = {
  readonly items: readonly TabStripItem[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly leading?: JSX.Element | undefined;
  readonly trailing?: JSX.Element | undefined;
  readonly onAdd?: (() => void) | undefined;
  /**
   * Listen for browser tab shortcuts on `document`.
   * Default false — enable on at most one active strip to avoid conflicts.
   */
  readonly keyboardScope?: boolean | undefined;
  readonly 'aria-label'?: string | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

type TabCellLookup = (id: string) => HTMLElement | undefined;

function stepTabId(
  items: readonly TabStripItem[],
  selectedId: string | null,
  delta: number
): string | null {
  const cur = items.findIndex((i) => i.id === selectedId);
  const next = cur < 0 ? 0 : (cur + delta + items.length) % items.length;
  return items[next]?.id ?? null;
}

function tablistArrowKey(
  key: string,
  items: readonly TabStripItem[],
  selectedId: string | null
): string | null {
  if (items.length === 0) return null;
  if (key === 'ArrowRight') return stepTabId(items, selectedId, 1);
  if (key === 'ArrowLeft') return stepTabId(items, selectedId, -1);
  if (key === 'Home') return items[0]?.id ?? null;
  if (key === 'End') return items[items.length - 1]?.id ?? null;
  return null;
}

function moveTabFocus(
  ev: KeyboardEvent,
  props: TabStripProps,
  cellOf: TabCellLookup
): void {
  if (ev.key === 'Delete') {
    const item = props.items.find((entry) => entry.id === props.selectedId);
    if (!item?.onClose) return;
    ev.preventDefault();
    const host = ev.currentTarget;
    item.onClose();
    onSettled(() => {
      const items = untrack(() => props.items);
      if (items.some((entry) => entry.id === item.id)) return;
      if (host instanceof HTMLElement)
        host
          .querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          ?.focus();
    });
    return;
  }
  const next = tablistArrowKey(ev.key, props.items, props.selectedId);
  if (next === null) return;
  ev.preventDefault();
  props.onSelect(next);
  cellOf(next)?.querySelector<HTMLElement>('[role="tab"]')?.focus();
}

function useSelectedTabVisibility(
  props: TabStripProps,
  cellOf: TabCellLookup
): void {
  createEffect(
    () => props.selectedId,
    (id) => {
      if (id === null) return;
      const el = cellOf(id);
      if (el !== undefined && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    { defer: true }
  );
}

function TabListOwner(props: {
  items: readonly TabStripItem[];
  idBase: string;
  label: string | undefined;
}): JSX.Element {
  return (
    <Show when={props.items.length > 0}>
      <TabsList
        class="sr-only"
        aria-label={props.label}
        aria-owns={props.items
          .map((item) => `${props.idBase}-${item.id}`)
          .join(' ')}
      />
    </Show>
  );
}

function hasSlot(slot: JSX.Element | undefined): boolean {
  return slot !== undefined && slot !== null;
}

function useTabStripShortcuts(props: TabStripProps): void {
  useDocumentShortcuts({
    enabled: () => props.keyboardScope === true,
    onKeyDown: (ev) =>
      handleTabStripKeyDown(ev, {
        items: props.items,
        selectedId: props.selectedId,
        onSelect: props.onSelect,
        onAdd: props.onAdd,
      }),
  });
}

function TabStripSlot(props: {
  readonly class: string;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <div class={props.class} style={{ height: `${TAB_MIN_HEIGHT}px` }}>
      {props.children}
    </div>
  );
}

type TabStripCellsProps = {
  readonly items: readonly TabStripItem[];
  readonly selectedId: string | null;
  readonly idBase: string;
  readonly cells: HTMLElement[];
};

function TabStripCells(props: TabStripCellsProps): JSX.Element {
  return (
    <For keyed={false} each={props.items}>
      {(item, index) => {
        const active = (): boolean => item().id === props.selectedId;
        const prevActive = (): boolean =>
          index > 0 && props.items[index - 1]?.id === props.selectedId;
        return (
          <TabStripTab
            item={item()}
            active={active()}
            reserveSeparatorBefore={index > 0}
            separatorVisible={index > 0 && !active() && !prevActive()}
            tabId={`${props.idBase}-${item().id}`}
            ref={(el) => {
              props.cells[index] = el;
            }}
          />
        );
      }}
    </For>
  );
}

function TabStripAddButton(props: {
  readonly onAdd: (() => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <SdkButton
      class="clickable clickableTint px-2 py-1 items-center justify-center rounded-tl-lg rounded-tr-lg overflow-hidden self-end"
      data-component="TabStripAdd"
      type="button"
      style={{ height: `${TAB_MIN_HEIGHT}px` }}
      aria-label={t`Add tab`}
      onClick={() => props.onAdd?.()}
    >
      <PlusIcon size="sm" tone="secondary" />
    </SdkButton>
  );
}

/** Controlled document tabs. Arrows, Home and End select; Delete closes the selected closable tab. The caller updates items and selection. */
export function TabStrip(props: TabStripProps): JSX.Element {
  const { t } = useLingui();
  const idBase = `ui-tab-${createUniqueId()}`;
  const cells: HTMLElement[] = [];
  const cellOf: TabCellLookup = (id) =>
    cells[untrack(() => props.items).findIndex((item) => item.id === id)];

  useTabStripShortcuts(props);
  useSelectedTabVisibility(props, cellOf);

  const showStandaloneAdd = (): boolean =>
    props.onAdd !== undefined && !hasSlot(props.trailing);

  return (
    <Tabs
      value={props.selectedId}
      onValueChange={(value) => {
        if (value !== null) props.onSelect(value);
      }}
      aria-label={props['aria-label'] ?? t`Tabs`}
      class="box grow-0 shrink-0 flex-row items-end gap-2 px-2 pt-1 pb-0 border-b border-border bg-surface-muted"
      {...dataAttrs({ component: 'TabStrip', ...props.dataSet })}
      style={{ height: `${TAB_MIN_HEIGHT + 4}px` }}
    >
      <Show when={hasSlot(props.leading)}>
        <TabStripSlot class="box shrink-0 px-1 self-end justify-center">
          {props.leading}
        </TabStripSlot>
      </Show>
      <TabListOwner
        items={props.items}
        idBase={idBase}
        label={props['aria-label']}
      />
      <ScrollView
        horizontal
        hideScrollbar
        grow
        self="stretch"
        fill
        align="end"
        gap="xs"
        tabIndex={-1}
        onKeyDown={(ev) => moveTabFocus(ev, props, cellOf)}
      >
        <TabStripCells
          items={props.items}
          selectedId={props.selectedId}
          idBase={idBase}
          cells={cells}
        />
      </ScrollView>
      <Show when={hasSlot(props.trailing)}>
        <TabStripSlot class="box shrink-0 self-end justify-center pl-1">
          {props.trailing}
        </TabStripSlot>
      </Show>
      <Show when={showStandaloneAdd()}>
        <TabStripAddButton onAdd={props.onAdd} />
      </Show>
    </Tabs>
  );
}
