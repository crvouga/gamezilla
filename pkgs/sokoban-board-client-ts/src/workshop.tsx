import type { JSX } from '@solidjs/web';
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

export function WarehouseCanvas(props: { children: JSX.Element }) {
  return <div class={styles['editorViewport']}>{props.children}</div>;
}
