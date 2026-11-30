import {
  type WindowEdge,
  type WindowGroup,
  type WindowLayout,
  type WindowLayoutCommand,
  type WindowSplitDirection,
  windowById,
  windowOfPanel,
} from './window-layout';
import { windowNeighbor } from './window-layout-geometry';

export type WindowKey = {
  readonly key: string;
  readonly altKey?: boolean | undefined;
  readonly shiftKey?: boolean | undefined;
};

const ARROW_EDGE: Readonly<Record<string, WindowEdge>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'top',
  ArrowDown: 'bottom',
};

export const WINDOW_TAB_KEYSHORTCUTS =
  'ArrowLeft ArrowRight Home End Shift+ArrowLeft Shift+ArrowRight Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Alt+Shift+ArrowLeft Alt+Shift+ArrowRight Alt+Shift+ArrowUp Alt+Shift+ArrowDown Delete';

export const WINDOW_SEPARATOR_KEYSHORTCUTS =
  'ArrowLeft ArrowRight ArrowUp ArrowDown Home End Enter';

function acrossWindows(
  layout: WindowLayout,
  at: { readonly group: WindowGroup; readonly panel: string },
  key: WindowKey
): WindowLayoutCommand | null {
  const edge = ARROW_EDGE[key.key];
  if (edge === undefined) return null;
  const neighbor = windowNeighbor(layout, at.group.id, edge);
  if (key.shiftKey !== true) {
    const next = windowById(layout, neighbor);
    return next === null ? null : { type: 'select', panel: next.active };
  }
  if (neighbor !== null)
    return { type: 'move', panel: at.panel, window: neighbor };
  if (at.group.tabs.length === 1) return null;
  return { type: 'split', panel: at.panel, window: at.group.id, edge };
}

function withinWindow(
  group: WindowGroup,
  panel: string,
  key: WindowKey
): WindowLayoutCommand | null {
  const at = group.tabs.indexOf(panel);
  const count = group.tabs.length;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[key.key];
  if (key.shiftKey === true) {
    if (step === undefined) return null;
    const index = at + step;
    if (index < 0 || index >= count) return null;
    return { type: 'move', panel, window: group.id, index };
  }
  const target = {
    Home: 0,
    End: count - 1,
    ArrowLeft: (at - 1 + count) % count,
    ArrowRight: (at + 1) % count,
  }[key.key];
  const next = target === undefined ? undefined : group.tabs[target];
  return next === undefined || next === panel
    ? null
    : { type: 'select', panel: next };
}

export function windowTabKeyCommand(
  layout: WindowLayout,
  panel: string,
  key: WindowKey
): WindowLayoutCommand | null {
  const group = windowOfPanel(layout, panel);
  if (group === null) return null;
  return key.altKey === true
    ? acrossWindows(layout, { group, panel }, key)
    : withinWindow(group, panel, key);
}

export const WINDOW_RESIZE_STEP = 0.02;
export const WINDOW_RESIZE_LARGE_STEP = 0.1;

export function windowSeparatorKeyCommand(
  separator: {
    readonly split: string;
    readonly index: number;
    readonly direction: WindowSplitDirection;
  },
  key: WindowKey
): WindowLayoutCommand | null {
  const { split, index } = separator;
  if (key.key === 'Enter') return { type: 'equalize', split };
  const step =
    key.shiftKey === true ? WINDOW_RESIZE_LARGE_STEP : WINDOW_RESIZE_STEP;
  const along: Readonly<Record<string, number>> =
    separator.direction === 'row'
      ? { ArrowLeft: -step, ArrowRight: step }
      : { ArrowUp: -step, ArrowDown: step };
  const delta = { Home: -1, End: 1, ...along }[key.key];
  return delta === undefined ? null : { type: 'resize', split, index, delta };
}

export function windowFlatTabKeyCommand(
  panels: readonly string[],
  panel: string,
  key: WindowKey
): WindowLayoutCommand | null {
  const at = panels.indexOf(panel);
  const count = panels.length;
  if (at === -1) return null;
  const target = {
    Home: 0,
    End: count - 1,
    ArrowLeft: (at - 1 + count) % count,
    ArrowRight: (at + 1) % count,
  }[key.key];
  const next = target === undefined ? undefined : panels[target];
  return next === undefined || next === panel
    ? null
    : { type: 'select', panel: next };
}
