import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { PaginationWindowItem } from '@pkgs/ui-root-shared-ts/build-pagination-window';
import { buildPaginationWindow } from '@pkgs/ui-root-shared-ts/build-pagination-window';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { colorVar } from '@pkgs/ui-root-shared-ts/document-palette';
import { dynamic, type JSX } from '@solidjs/web';
import {
  Pagination,
  PaginationFirst,
  PaginationLast,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@ui-sdk/solid/pagination';
import { For, Show } from 'solid-js';
import type { IconComponent } from '../create-icon/index';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from '../icons';

const DEFAULT_SIZE = 28;
const DEFAULT_SIBLING_COUNT = 1;
const ICON_SIZE = 'sm';
const HIT_TARGET = 44;

export type PaginationControlsProps = {
  /** 0-based current page. */
  readonly pageIndex: number;
  readonly pageCount: number;
  readonly onPageChange: (pageIndex: number) => void;
  /** Pages shown on each side of the current page. Defaults to 1. */
  readonly siblingCount?: number | undefined;
  /** Visual circle diameter in px (hit target stays 44). Defaults to 28. */
  readonly size?: number | undefined;
  readonly disabled?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  readonly dataSet?: ComponentDataSet | undefined;
};

const HIT_STYLE: JSX.CSSProperties = {
  'min-width': `${HIT_TARGET}px`,
  'min-height': `${HIT_TARGET}px`,
  'align-items': 'center',
  'justify-content': 'center',
};

function circleStyle(size: number, active: boolean): JSX.CSSProperties {
  return {
    width: `${size}px`,
    height: `${size}px`,
    'align-items': 'center',
    'justify-content': 'center',
    'background-color': active ? colorVar('tintSubtle') : colorVar('surface'),
  };
}

function NavButton(props: {
  readonly label: string;
  readonly size: number;
  readonly disabled: boolean;
  readonly step: typeof PaginationPrevious;
  readonly icon: IconComponent;
}): JSX.Element {
  const NavIcon = dynamic(() => props.icon);
  return (
    <props.step
      render={(attrs) => <button {...attrs} disabled={props.disabled} />}
      class={[
        'clickable clickableTint rounded-full',
        { 'opacity-disabled cursor-not-allowed': props.disabled },
      ]}
      style={HIT_STYLE}
      aria-label={props.label}
      title={props.label}
    >
      <div class="box rounded-full" style={circleStyle(props.size, false)}>
        <NavIcon size={ICON_SIZE} />
      </div>
    </props.step>
  );
}

function LeadingNavs(props: {
  readonly size: number;
  readonly navDisabled: boolean;
  readonly atStart: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <NavButton
        label={t`Start`}
        size={props.size}
        disabled={props.navDisabled || props.atStart}
        step={PaginationFirst}
        icon={ChevronsLeftIcon}
      />
      <NavButton
        label={t`Previous`}
        size={props.size}
        disabled={props.navDisabled || props.atStart}
        step={PaginationPrevious}
        icon={ChevronLeftIcon}
      />
    </>
  );
}

function TrailingNavs(props: {
  readonly size: number;
  readonly navDisabled: boolean;
  readonly atEnd: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <NavButton
        label={t`Next`}
        size={props.size}
        disabled={props.navDisabled || props.atEnd}
        step={PaginationNext}
        icon={ChevronRightIcon}
      />
      <NavButton
        label={t`End`}
        size={props.size}
        disabled={props.navDisabled || props.atEnd}
        step={PaginationLast}
        icon={ChevronsRightIcon}
      />
    </>
  );
}

type PaginationPageItem = Extract<PaginationWindowItem, { type: 'page' }>;

function PageGap(props: { readonly size: number }): JSX.Element {
  return (
    <div
      class="box rounded-full"
      style={{
        ...HIT_STYLE,
        width: `${props.size}px`,
        height: `${props.size}px`,
      }}
      aria-hidden="true"
    >
      <p class="text textFootnote">…</p>
    </div>
  );
}

function PageLink(props: {
  readonly page: PaginationPageItem;
  readonly current: number;
  readonly size: number;
  readonly disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const pageLabel = (pageIndex: number): string => {
    const label = String(pageIndex + 1);
    return t`Page ${label}`;
  };
  const active = () => props.page.pageIndex === props.current;
  const label = () => String(props.page.pageIndex + 1);
  return (
    <PaginationLink
      page={props.page.pageIndex + 1}
      render={(attrs) => <button {...attrs} disabled={props.disabled} />}
      class={[
        'clickable clickableTint rounded-full',
        { 'opacity-disabled cursor-not-allowed': props.disabled },
      ]}
      style={HIT_STYLE}
      aria-label={pageLabel(props.page.pageIndex)}
    >
      <div class="box rounded-full" style={circleStyle(props.size, active())}>
        <p
          class="text textFootnote"
          style={{
            color: active() ? colorVar('tint') : colorVar('textSecondary'),
            'font-weight': active() ? '600' : '400',
          }}
        >
          {label()}
        </p>
      </div>
    </PaginationLink>
  );
}

function PageSlot(props: {
  readonly item: PaginationWindowItem;
  readonly pageIndex: number;
  readonly size: number;
  readonly disabled: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.item.type === 'page' ? props.item : undefined}
      fallback={<PageGap size={props.size} />}
    >
      {(page) => (
        <PageLink
          page={page()}
          current={props.pageIndex}
          size={props.size}
          disabled={props.disabled}
        />
      )}
    </Show>
  );
}

/**
 * `PaginationControls` -- circular Start / Prev / page window / Next / End.
 *
 * Page index is 0-based. The middle strip is built by
 * {@link buildPaginationWindow}. Every control is a `Clickable` with a
 * 44px hit target wrapping a `size`-px visual circle; the active page carries
 * `aria-current="page"`. Rendered as `<nav aria-label="Pagination">`.
 */
export function PaginationControls(
  props: PaginationControlsProps
): JSX.Element {
  const { t } = useLingui();
  const size = () => props.size ?? DEFAULT_SIZE;
  const lastIndex = () => Math.max(0, props.pageCount - 1);
  const atStart = () => props.pageIndex <= 0;
  const atEnd = () => props.pageIndex >= lastIndex();
  const disabled = () => props.disabled === true;
  const navDisabled = () => disabled() || props.pageCount <= 0;
  const items = () =>
    buildPaginationWindow(
      props.pageIndex,
      props.pageCount,
      props.siblingCount ?? DEFAULT_SIBLING_COUNT
    );
  const go = (next: number): void => {
    if (disabled() || props.pageCount <= 0) return;
    const clamped = Math.min(Math.max(0, next), lastIndex());
    if (clamped !== props.pageIndex) props.onPageChange(clamped);
  };

  return (
    <Pagination
      page={props.pageIndex + 1}
      pageCount={props.pageCount}
      disabled={navDisabled()}
      siblings={props.siblingCount ?? DEFAULT_SIBLING_COUNT}
      onPageChange={(page) => go(page - 1)}
      class="box flex-row items-center"
      {...dataAttrs({ component: 'PaginationControls', ...props.dataSet })}
      aria-label={t`Pagination`}
    >
      <LeadingNavs
        size={size()}
        navDisabled={navDisabled()}
        atStart={atStart()}
      />
      <For each={items()}>
        {(item) => (
          <PageSlot
            item={item}
            pageIndex={props.pageIndex}
            size={size()}
            disabled={disabled()}
          />
        )}
      </For>
      <TrailingNavs size={size()} navDisabled={navDisabled()} atEnd={atEnd()} />
    </Pagination>
  );
}
