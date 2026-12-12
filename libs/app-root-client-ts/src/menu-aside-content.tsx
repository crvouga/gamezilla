import { useMenuSectionLayout } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import './settings-layout.css';

/**
 * Loose content on a menu screen (a copy field, an action button, a notice)
 * that is not a row of a section. On desktop, where sections put their
 * labels in a column of their own, it sits in the rows' column instead of
 * spanning under the labels.
 */
export function MenuAsideContent(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const layout = useMenuSectionLayout();
  return (
    <Show when={layout() === 'aside'} fallback={props.children}>
      <div data-menu-aside-content="">{props.children}</div>
    </Show>
  );
}
