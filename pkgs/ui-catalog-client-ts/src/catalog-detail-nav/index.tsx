/** @jsxImportSource @solidjs/web */

import { cssPx } from '@pkgs/ui-root-shared-ts/css-px';
import { Button as SdkButton } from '@ui-sdk/solid/button';
/**
 * `CatalogDetailNav` -- slim prev / next controls for a catalog detail screen.
 *
 * Use inside a screen `footer` slot (app screens) or as the inner row of
 * {@link CatalogDetail}'s bottom chrome bar (embeds). Clamped at the ends
 * (buttons disabled); no wrap-around.
 */

import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { CatalogItem } from '@pkgs/ui-root-shared-ts/catalog-item';
import { resolveCatalogNeighbor } from '@pkgs/ui-root-shared-ts/catalog-item';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';

const NAV_VISUAL_SIZE = 36;
const NAV_HIT_SIZE = 44;

export type CatalogDetailNavProps = {
  items: readonly CatalogItem[];
  currentId: string;
  onNavigate: (id: string) => void;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function NavButton(props: {
  label: string;
  icon: IconComponent;
  target: CatalogItem | null;
  onNavigate: (id: string) => void;
}): JSX.Element {
  const NavIcon = dynamic(() => props.icon);
  return (
    <SdkButton
      class={[
        'clickable clickableOpacity items-center justify-center',
        { 'opacity-disabled': props.target === null },
      ]}
      type="button"
      style={{
        width: cssPx(NAV_HIT_SIZE),
        height: cssPx(NAV_HIT_SIZE),
      }}
      aria-label={props.label}
      disabled={props.target === null}
      onClick={() => {
        if (props.target !== null) props.onNavigate(props.target.id);
      }}
    >
      <div
        class="box rounded-full items-center justify-center"
        style={{
          width: cssPx(NAV_VISUAL_SIZE),
          height: cssPx(NAV_VISUAL_SIZE),
        }}
      >
        <NavIcon size={18} />
      </div>
    </SdkButton>
  );
}

export function CatalogDetailNav(props: CatalogDetailNavProps): JSX.Element {
  const { t } = useLingui();
  const neighbor = createMemo(() =>
    resolveCatalogNeighbor(props.items, props.currentId)
  );
  const label = () => neighbor().current?.label ?? props.currentId;
  const position = () => {
    const n = neighbor();
    const total = n.total;
    if (n.index < 0) return t`— of ${total}`;
    const current = n.index + 1;
    return t`${current} of ${total}`;
  };

  return (
    <nav
      class="box flex-row items-center justify-between gap-2 py-1"
      {...dataAttrs({ component: 'CatalogDetailNav', ...props.dataSet })}
    >
      <NavButton
        label={t`Previous`}
        icon={ChevronLeftIcon}
        target={neighbor().prev}
        onNavigate={props.onNavigate}
      />
      <div class="box flex-1 items-center gap-1">
        <label class="text textLabel">{label()}</label>
        <p class="text textCaption text-text-secondary">{position()}</p>
      </div>
      <NavButton
        label={t`Next`}
        icon={ChevronRightIcon}
        target={neighbor().next}
        onNavigate={props.onNavigate}
      />
    </nav>
  );
}
