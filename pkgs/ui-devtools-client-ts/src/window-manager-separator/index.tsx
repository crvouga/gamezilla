import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { WindowSeparatorFrame } from '@pkgs/ui-devtools-shared-ts/window-layout-geometry';
import {
  WINDOW_SEPARATOR_KEYSHORTCUTS,
  windowSeparatorKeyCommand,
} from '@pkgs/ui-devtools-shared-ts/window-layout-keyboard';
import { componentId, dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import styles from '../window-manager/window-manager.module.css';
import {
  useWindowManager,
  type WindowManagerApi,
} from '../window-manager-context';
import { captureWindowPointer } from '../window-manager-drag';
import { WINDOW_GAP } from '../window-manager-types';
import { WindowSplitter } from './window-splitter';

export type WindowManagerSeparatorProps = {
  readonly frame: WindowSeparatorFrame;
};

type Grip = {
  readonly pointerId: number;
  readonly at: number;
  readonly value: number;
};

function separatorStyle(frame: WindowSeparatorFrame): JSX.CSSProperties {
  const half = WINDOW_GAP / 2;
  const { rect } = frame;
  return frame.direction === 'row'
    ? {
        left: `calc(${rect.left * 100}% - ${half}px)`,
        top: `calc(${rect.top * 100}% + ${half}px)`,
        width: `${WINDOW_GAP}px`,
        height: `calc(${rect.height * 100}% - ${WINDOW_GAP}px)`,
      }
    : {
        left: `calc(${rect.left * 100}% + ${half}px)`,
        top: `calc(${rect.top * 100}% - ${half}px)`,
        width: `calc(${rect.width * 100}% - ${WINDOW_GAP}px)`,
        height: `${WINDOW_GAP}px`,
      };
}

type SeparatorDrag = {
  readonly active: () => boolean;
  readonly resize: (value: number) => void;
  readonly pointerDown: (event: PointerEvent) => void;
  readonly pointerMove: (event: PointerEvent) => void;
  readonly pointerEnd: () => void;
};

function createSeparatorDrag(
  api: WindowManagerApi,
  frame: () => WindowSeparatorFrame
): SeparatorDrag {
  const [grip, setGrip] = createSignal<Grip | null>(null);
  const row = (): boolean => frame().direction === 'row';
  const along = (event: PointerEvent): number =>
    row() ? event.clientX : event.clientY;
  const resize = (value: number): void => {
    const current = frame();
    const delta = (value - current.value) / 100;
    if (delta === 0) return;
    api.dispatch({
      type: 'resize',
      split: current.split,
      index: current.index,
      delta,
    });
  };
  return {
    active: () => grip() !== null,
    resize,
    pointerDown: (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      captureWindowPointer(event.currentTarget, event.pointerId);
      setGrip({
        pointerId: event.pointerId,
        at: along(event),
        value: frame().value,
      });
    },
    pointerMove: (event) => {
      const held = grip();
      const box = api.bounds();
      if (held === null || event.pointerId !== held.pointerId) return;
      const size = (row() ? box?.width : box?.height) ?? 0;
      const extent = size * frame().extent;
      if (extent <= 0) return;
      resize(held.value + ((along(event) - held.at) / extent) * 100);
    },
    pointerEnd: () => setGrip(null),
  };
}

function separatorKeyDown(
  api: WindowManagerApi,
  frame: () => WindowSeparatorFrame
): (event: KeyboardEvent) => void {
  return (event) => {
    const command = windowSeparatorKeyCommand(frame(), event);
    if (command === null) return;
    event.preventDefault();
    api.dispatch(command);
  };
}

/** A divider of a `WindowManager`. Renders inside one. */
export function WindowManagerSeparator(
  props: WindowManagerSeparatorProps
): JSX.Element {
  const { t } = useLingui();
  const api = useWindowManager();
  const frame = () => props.frame;
  const drag = createSeparatorDrag(api, frame);
  const row = (): boolean => props.frame.direction === 'row';
  return (
    <WindowSplitter
      class={[
        `box absolute z-2 touch-none ${styles['separator'] ?? ''}`,
        {
          'cursor-col-resize': row(),
          'cursor-row-resize': !row(),
        },
      ]}
      data-component={componentId('WindowManagerSeparator')}
      {...dataAttrs({
        'window-part': 'separator',
        'split-id': props.frame.split,
        'split-index': String(props.frame.index),
        active: String(drag.active()),
      })}
      style={separatorStyle(props.frame)}
      value={props.frame.value}
      min={props.frame.min}
      max={props.frame.max}
      onValueChange={drag.resize}
      aria-label={
        row() ? t`Resize windows left and right` : t`Resize windows up and down`
      }
      aria-orientation={row() ? 'vertical' : 'horizontal'}
      aria-keyshortcuts={WINDOW_SEPARATOR_KEYSHORTCUTS}
      onPointerDown={drag.pointerDown}
      onPointerMove={drag.pointerMove}
      onPointerUp={drag.pointerEnd}
      onPointerCancel={drag.pointerEnd}
      onDblClick={() =>
        api.dispatch({ type: 'equalize', split: props.frame.split })
      }
      onKeyDown={separatorKeyDown(api, frame)}
    />
  );
}
