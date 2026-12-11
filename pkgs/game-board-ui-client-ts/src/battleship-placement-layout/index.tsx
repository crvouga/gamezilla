import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import styles from './battleship-placement-layout.module.css';

/** Keeps fleet placement controls with the working grid and a legible full-fleet overview. */
export function BattleshipPlacementLayout(props: {
  /** How far along the fleet is, above the map and the working grid. */
  header?: JSX.Element;
  controls: JSX.Element;
  working: JSX.Element;
  commands?: JSX.Element;
  /** Region selection sits immediately above placement guidance and the grid. */
  region?: JSX.Element;
  /** Reserved inline guidance/refusal space keeps the bow targets stationary. */
  feedback?: JSX.Element;
  overview: JSX.Element;
  overviewLabel: string;
  inspection?: boolean;
}): JSX.Element {
  return (
    <div
      class={styles['layout']}
      data-inspection={String(props.inspection === true)}
      {...dataAttrs({ component: 'BattleshipPlacementLayout' })}
    >
      <div class={styles['header']}>{props.header}</div>
      <div class={styles['toolbar']}>
        <div class={styles['controls']}>{props.controls}</div>
        <div class={styles['commands']}>{props.commands}</div>
      </div>
      <div class={styles['feedback']}>
        <div>{props.region}</div>
        {props.feedback}
      </div>
      <div class={styles['working']}>{props.working}</div>
      <div class={styles['overview']}>
        <VisuallyHidden>{props.overviewLabel}</VisuallyHidden>
        {props.overview}
      </div>
    </div>
  );
}
