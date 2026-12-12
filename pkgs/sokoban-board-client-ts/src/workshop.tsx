import type { JSX } from '@solidjs/web';
import { useWarehouseGestures } from './gestures';
import styles from './warehouse.module.css';

/** Paints the builder's grid and palette as the warehouse being played. */
export function WarehouseWorkshop(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <div class={styles['workshop']} data-workshop="">
      {props.children}
    </div>
  );
}

export function WarehouseCanvas(props: {
  columns: number;
  rows: number;
  children: JSX.Element;
}) {
  let viewport: HTMLDivElement | undefined;
  const gestures = useWarehouseGestures({
    editor: true,
    puzzle: () => props,
    columns: () => props.columns,
    rows: () => props.rows,
    step: () => undefined,
    tap: (index) =>
      viewport?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.click(),
  });
  return (
    <div
      class={styles['editorViewport']}
      ref={(element) => {
        viewport = element;
        gestures.bind(element);
      }}
    >
      {props.children}
    </div>
  );
}
