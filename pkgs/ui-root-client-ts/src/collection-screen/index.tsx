import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { ScreenBase } from '../screen-base/index';
import type { ScreenBaseProps } from '../screen-base-types';
import styles from '../screen-layouts.module.css';
import { createScreenSlot } from '../screen-slot';
import { useLayoutMode } from '../use-layout-mode';

export type CollectionScreenProps = Pick<
  ScreenBaseProps,
  | 'screenId'
  | 'breadcrumbs'
  | 'actions'
  | 'keepsActionRow'
  | 'primaryAction'
  | 'dataSet'
  | 'renderActionsMenu'
> & {
  /** Pinned search, filters, or notices above the independently scrolling list. */
  controls?: JSX.Element | undefined;
  /** A ScreenBodyVirtualList / ScreenBodyScrollView, or an empty/loading state. */
  children: JSX.Element;
  /**
   * Desktop context beside the list (a 320px column at the trailing edge):
   * what helps a person act on the collection, such as who is playing now
   * or what needs an answer. Desktop only; a phone shows the list alone, so
   * nothing here may be the only way to reach something.
   */
  aside?: JSX.Element | undefined;
};

/**
 * A viewport-sized collection; the list owns scrolling, filters stay
 * visible. On desktop every collection takes the whole content column from
 * the breadcrumb's edge (the `list` measure), so no collection stops short
 * of the others; an `aside` sits beside the list.
 */
export function CollectionScreen(props: CollectionScreenProps): JSX.Element {
  const controls = createScreenSlot(() => props.controls);
  const mode = useLayoutMode();
  const aside = (): JSX.Element | undefined =>
    mode() === 'wide' ? props.aside : undefined;
  return (
    <ScreenBase
      screenId={props.screenId}
      breadcrumbs={props.breadcrumbs}
      actions={props.actions}
      keepsActionRow={props.keepsActionRow}
      primaryAction={props.primaryAction}
      renderActionsMenu={props.renderActionsMenu}
      measure="list"
      dataSet={{ component: 'CollectionScreen', ...props.dataSet }}
      content={() => (
        <div
          class={[
            styles['collectionSplit'],
            { [styles['collectionSplitAside'] ?? '']: !!aside() },
          ]}
        >
          <div class={styles['collection']}>
            <Show when={controls.present()}>
              <div
                class={`${styles['fixed']} gap-2`}
                {...dataAttrs({ component: 'CollectionControls' })}
              >
                {controls.content()}
              </div>
            </Show>
            <div
              class={styles['collection']}
              {...dataAttrs({ component: 'CollectionBody' })}
            >
              {props.children}
            </div>
          </div>
          <Show when={aside()}>
            {(node) => (
              <aside
                class={styles['collectionAside']}
                {...dataAttrs({ component: 'CollectionAside' })}
              >
                {node()}
              </aside>
            )}
          </Show>
        </div>
      )}
    />
  );
}
