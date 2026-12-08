import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  clampPaletteSelection,
  nextPaletteSelection,
} from '@pkgs/ui-root-shared-ts/command-palette-keyboard';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { MODAL_CONTENT_MARGIN_STEP } from '@pkgs/ui-root-shared-ts/modal-size';
import { swipeBackdropOpacity } from '@pkgs/ui-root-shared-ts/swipe-dismiss';
import type { JSX } from '@solidjs/web';
import { command } from '@ui-sdk/core/command';
import { createParts } from '@ui-sdk/solid/primitive';
import {
  createEffect,
  createMemo,
  createUniqueId,
  Show,
  untrack,
} from 'solid-js';
import { CommandPaletteEmpty } from '../command-palette-empty/index';
import type { PaletteItemRow, PaletteRows } from '../command-palette-filter';
import { buildPaletteRows, selectableRows } from '../command-palette-filter';
import { CommandPaletteHint } from '../command-palette-hint/index';
import { CommandPaletteInput } from '../command-palette-input/index';
import {
  CommandPaletteList,
  commandPaletteRowId,
} from '../command-palette-list/index';
import type { CommandRegistryContextValue } from '../command-registry-context/index';
import { useCommandRegistry } from '../command-registry-context/index';
import { ModalContent } from '../modal-content/index';
import { ModalDismissContext } from '../modal-dismiss-context/index';
import { ModalRoot } from '../modal-root/index';
import { Spinner } from '../spinner/index';
import { useUiCue } from '../theme-context/index';
import { isCommandEnabled } from '../types';
import { useSwipeDismiss } from '../use-swipe-dismiss';

const { Root: Command, Status: CommandStatus } = createParts(command, {
  root: 'div',
  status: 'div',
});
const TOP_INSET_STEP = 12;

export type CommandPaletteProps = {
  /** Hint shown under the list (e.g. keyboard shortcuts). */
  footerLegend?: JSX.Element | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  /** DOM identifiers for the search input. */
  inputDataSet?: ComponentDataSet | undefined;
};

type PaletteModel = {
  rows: () => PaletteRows;
  items: () => PaletteItemRow[];
  activeId: () => string | undefined;
  onKeyDown: (ev: KeyboardEvent) => void;
};

function createPaletteModel(
  reg: CommandRegistryContextValue,
  listboxId: string
): PaletteModel {
  const rows = createMemo(() =>
    buildPaletteRows(reg.commands(), reg.query(), reg.historyIds())
  );
  const items = createMemo(() => selectableRows(rows().rows));
  createEffect(
    () => rows().selectableCount,
    (count) => {
      reg.setSelectedIndex((prev) => clampPaletteSelection(prev, count));
    }
  );
  const activeId = (): string | undefined => {
    const item = items()[reg.selectedIndex()];
    return item === undefined
      ? undefined
      : commandPaletteRowId(listboxId, item.command.id);
  };
  const onKeyDown = (ev: KeyboardEvent): void => {
    if (untrack(reg.runningId) !== null) return;
    const count = untrack(items).length;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      const item = untrack(items)[untrack(reg.selectedIndex)];
      if (item !== undefined) void reg.invoke(item.command.id);
      return;
    }
    const next = nextPaletteSelection({
      key: ev,
      current: untrack(reg.selectedIndex),
      count,
    });
    if (next !== null) {
      ev.preventDefault();
      reg.setSelectedIndex(next);
    }
  };
  return { rows, items, activeId, onKeyDown };
}

function PaletteSearch(props: {
  reg: CommandRegistryContextValue;
  model: PaletteModel;
  listboxId: string;
  inputDataSet: ComponentDataSet | undefined;
  running: boolean;
}): JSX.Element {
  return (
    <>
      <div class="box h-4 items-center">
        <Show when={props.running}>
          <Spinner size="sm" />
        </Show>
      </div>
      <div class="box px-3 py-2">
        <CommandPaletteInput
          value={props.reg.query()}
          onChangeText={props.reg.setQuery}
          onKeyDown={props.model.onKeyDown}
          editable={!props.running}
          listboxId={props.listboxId}
          activeDescendantId={props.model.activeId()}
          dataSet={props.inputDataSet}
        />
      </div>
    </>
  );
}

function PaletteResults(props: {
  reg: CommandRegistryContextValue;
  model: PaletteModel;
  listboxId: string;
  running: boolean;
}): JSX.Element {
  const cue = useUiCue();
  return (
    <Show
      when={props.model.rows().rows.length > 0}
      fallback={<CommandPaletteEmpty />}
    >
      <CommandPaletteList
        listboxId={props.listboxId}
        rows={props.model.rows().rows}
        selectedIndex={props.reg.selectedIndex()}
        query={props.reg.query()}
        runningId={props.reg.runningId()}
        getError={props.reg.getError}
        onSelectIndex={props.reg.setSelectedIndex}
        onActivate={(id) => {
          if (props.running) return;
          cue('pick');
          void props.reg.invoke(id);
        }}
      />
    </Show>
  );
}

function PaletteCard(props: {
  reg: CommandRegistryContextValue;
  model: PaletteModel;
  listboxId: string;
  footerLegend: JSX.Element | undefined;
  inputDataSet: ComponentDataSet | undefined;
}): JSX.Element {
  const reg = untrack(() => props.reg);
  const model = untrack(() => props.model);
  const running = (): boolean => reg.runningId() !== null;
  const cue = useUiCue();
  const { t } = useLingui();
  const commands = createMemo(() =>
    model.items().map(({ command }) => ({
      value: command.id,
      label: command.title,
      disabled: running() || !isCommandEnabled(command),
    }))
  );
  return (
    <Command
      items={commands()}
      aria-label={t`Available commands`}
      query={reg.query()}
      onQueryChange={reg.setQuery}
      value={commands()[reg.selectedIndex()]?.value ?? null}
      onValueChange={(value) => {
        const index = commands().findIndex((item) => item.value === value);
        if (index >= 0) reg.setSelectedIndex(index);
      }}
      filter={false}
      autoHighlight={false}
      onAction={(id) => {
        if (running()) return undefined;
        cue('pick');
        return reg.invoke(id);
      }}
      class="box rounded-sheet border border-border overflow-hidden bg-surface-overlay"
      data-component="CommandPaletteCard"
    >
      <PaletteSearch
        reg={reg}
        model={model}
        listboxId={props.listboxId}
        inputDataSet={props.inputDataSet}
        running={running()}
      />
      <PaletteResults
        reg={reg}
        model={model}
        listboxId={props.listboxId}
        running={running()}
      />
      <CommandStatus class="sr-only">
        {reg.query() === '' ? '' : t`Matching commands: ${commands().length}`}
      </CommandStatus>
      <CommandPaletteHint legend={props.footerLegend} />
    </Command>
  );
}

/**
 * `CommandPalette` -- ⌘K-style dialog listing registered commands.
 *
 * Built on {@link ModalRoot} (surface stack + focus trap + Escape). The card
 * sits near the top of the viewport; clicking the scrim closes. Rows come
 * from {@link buildPaletteRows} (fuzzy search, or Recent + categories), and
 * Arrow / Home / End / Tab move the selection while Enter runs it.
 */
export function CommandPalette(props: CommandPaletteProps): JSX.Element {
  const { t } = useLingui();
  const reg = useCommandRegistry();
  const listboxId = `command-palette-listbox-${createUniqueId()}`;
  const swipe = useSwipeDismiss({
    directions: () => ['up', 'down'],
    enabled: () => reg.isOpen(),
    onDismiss: () => reg.close(),
  });
  const scrimStyle = (): JSX.CSSProperties =>
    swipe.swiping()
      ? { opacity: String(swipeBackdropOpacity(swipe.progress())) }
      : {};
  return (
    <ModalRoot
      visible={reg.isOpen()}
      onRequestClose={reg.close}
      stackId="command-palette"
      label={t`Command palette`}
      dataSet={{ component: 'CommandPalette', ...props.dataSet }}
    >
      <ModalDismissContext value={swipe}>
        <div ref={swipe.ref} class="box flex-1 w-full h-full">
          <div
            class="box absolute inset-0 bg-scrim"
            data-component="ModalScrim"
            aria-hidden="true"
            style={scrimStyle()}
            {...swipe.attrs()}
            onClick={() => reg.close()}
          />
          <div
            class={[
              'box absolute inset-0 items-center justify-start',
              { boxNone: true },
            ]}
            style={{
              'padding-top': `${TOP_INSET_STEP * 4}px`,
              'padding-left': `${MODAL_CONTENT_MARGIN_STEP * 4}px`,
              'padding-right': `${MODAL_CONTENT_MARGIN_STEP * 4}px`,
            }}
          >
            <ModalContent size="medium" padded={false}>
              <PaletteCard
                reg={reg}
                model={createPaletteModel(reg, listboxId)}
                listboxId={listboxId}
                footerLegend={props.footerLegend}
                inputDataSet={props.inputDataSet}
              />
            </ModalContent>
          </div>
        </div>
      </ModalDismissContext>
    </ModalRoot>
  );
}
