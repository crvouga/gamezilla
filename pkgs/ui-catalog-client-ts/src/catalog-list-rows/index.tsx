/** @jsxImportSource @solidjs/web */

import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { CatalogItem } from '@pkgs/ui-root-shared-ts/catalog-item';
import { groupCatalogItems } from '@pkgs/ui-root-shared-ts/catalog-item';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';

export type CatalogListRowsProps = {
  items: readonly CatalogItem[];
  onSelect: (id: string) => void;
};

/**
 * Category-grouped rows for {@link CatalogList}: the settings idiom, one
 * {@link MenuSection} (caption title, hairline panel) of {@link MenuRow}s
 * per category.
 */
export function CatalogListRows(props: CatalogListRowsProps): JSX.Element {
  const { t } = useLingui();
  const groups = createMemo(() => groupCatalogItems(props.items));
  return (
    <Show
      when={props.items.length > 0}
      fallback={
        <EmptyState
          variant="compact"
          title={t`No matching items`}
          body={t`Try a different search term.`}
        />
      }
    >
      <For each={groups()}>
        {(group) => (
          <CatalogGroupBlock
            category={group.category}
            items={group.items}
            onSelect={props.onSelect}
          />
        )}
      </For>
    </Show>
  );
}

function CatalogGroupBlock(props: {
  category: string | null;
  items: readonly CatalogItem[];
  onSelect: (id: string) => void;
}): JSX.Element {
  return (
    <MenuSection title={props.category ?? undefined}>
      <For each={props.items}>
        {(item) => (
          <MenuRow title={item.label} onClick={() => props.onSelect(item.id)} />
        )}
      </For>
    </MenuSection>
  );
}
