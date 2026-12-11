import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import type { ScreenMeasure } from '../screen-base-types';
import styles from '../screen-layouts.module.css';
import { useScreenMeasure } from '../use-screen-measure';

/**
 * Shared measure and section rhythm for routed screen bodies and footers.
 * Capped and centered on compact hosts; on desktop only `prose` stays capped
 * and centered, and every other measure fills the frame
 * ({@link useScreenMeasure}).
 */
export function ScreenColumn(props: {
  children: JSX.Element;
  width?: ScreenMeasure | undefined;
}): JSX.Element {
  const measure = useScreenMeasure(() => props.width ?? 'prose');
  return (
    <div
      class={[
        styles['column'],
        { 'mx-auto': measure().centered, grow: props.width === 'full' },
      ]}
      style={{ 'max-width': measure().maxWidth }}
      {...dataAttrs({ component: 'ScreenColumn' })}
    >
      {props.children}
    </div>
  );
}
