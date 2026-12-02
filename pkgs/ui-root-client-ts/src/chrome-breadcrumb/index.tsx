import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For, Show } from 'solid-js';
import { ChevronRightIcon } from '../icons';

export type ChromeCrumb = {
  name: JSX.Element;
  onClick?: (() => void) | undefined;
  leading?: JSX.Element | undefined;
  nameTestId?: string | undefined;
  linkTestId?: string | undefined;
};

export type ChromeBreadcrumbSize = 'navigationTitle' | 'subtitle';

export type ChromeBreadcrumbProps = {
  crumbs: readonly ChromeCrumb[];
  /** Default `navigationTitle`. */
  size?: ChromeBreadcrumbSize | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const SIZE: Readonly<Record<ChromeBreadcrumbSize, string>> = {
  navigationTitle: 'textNavigationTitle',
  subtitle: 'textSubtitle',
};

const SEPARATOR_SIZE = 'md';

function CrumbBody(props: {
  crumb: ChromeCrumb;
  size: ChromeBreadcrumbSize;
  current: boolean;
}): JSX.Element {
  return (
    <>
      {props.crumb.leading}
      <span
        class={[
          `text ${SIZE[props.size]} line-clamp-1 min-w-0`,
          {
            'text-text': props.current,
            'text-text-secondary': !props.current,
          },
        ]}
        data-testid={props.crumb.nameTestId}
      >
        {props.crumb.name}
      </span>
    </>
  );
}

function CrumbSeparator(): JSX.Element {
  return (
    <span class="box shrink-0" aria-hidden="true">
      <ChevronRightIcon size={SEPARATOR_SIZE} tone="secondary" />
    </span>
  );
}

function CrumbPlace(props: {
  crumb: ChromeCrumb;
  size: ChromeBreadcrumbSize;
  isCurrent: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.crumb.onClick}
      fallback={
        <span
          class="box flex-row items-center gap-2 min-w-0 shrink"
          aria-current={props.isCurrent ? 'page' : undefined}
        >
          <CrumbBody
            crumb={props.crumb}
            size={props.size}
            current={props.isCurrent}
          />
        </span>
      }
    >
      {(onClick) => (
        <SdkButton
          type="button"
          role="link"
          class="clickable clickableTint box flex-row items-center gap-2 min-w-0 shrink h-10 px-2 -mx-2 rounded-control"
          data-component="ChromeBreadcrumbLink"
          data-testid={props.crumb.linkTestId}
          onClick={() => onClick()()}
        >
          <CrumbBody crumb={props.crumb} size={props.size} current={false} />
        </SdkButton>
      )}
    </Show>
  );
}

function CrumbItem(props: {
  crumb: ChromeCrumb;
  index: number;
  isLast: boolean;
  size: ChromeBreadcrumbSize;
}): JSX.Element {
  return (
    <li
      class={[
        'box flex-row items-center gap-1 min-w-0',
        {
          'shrink-0': props.isLast,
          shrink: !props.isLast,
        },
      ]}
    >
      <Show when={props.index > 0}>
        <CrumbSeparator />
      </Show>
      <CrumbPlace
        crumb={props.crumb}
        size={props.size}
        isCurrent={props.isLast}
      />
    </li>
  );
}

/**
 * `ChromeBreadcrumb` -- where a host's chrome bar is, as one line of places
 * (`Friday game night › Chess`): the bar's one navigation control. A place
 * with `onClick` is a link (the way back is the parent's name, never a
 * second "Back" beside it); the last place without one is the current one,
 * in the full ink; the rest are quiet. Every name truncates on its own, so
 * a long room name never pushes the current place out of view.
 *
 * @example
 * ```tsx
 * <ChromeBreadcrumb
 *   size="subtitle"
 *   crumbs={[{ name: room(), onClick: back }, { name: game() }]}
 * />
 * ```
 */
export function ChromeBreadcrumb(props: ChromeBreadcrumbProps): JSX.Element {
  const { t } = useLingui();
  const size = (): ChromeBreadcrumbSize => props.size ?? 'navigationTitle';
  const last = (): number => props.crumbs.length - 1;
  return (
    <nav
      class="box min-w-0 max-w-full shrink"
      aria-label={t`Breadcrumb`}
      {...dataAttrs({ component: 'ChromeBreadcrumb', ...props.dataSet })}
    >
      <ol class="box flex-row items-center gap-1 min-w-0">
        <For each={props.crumbs}>
          {(crumb, index) => (
            <CrumbItem
              crumb={crumb}
              index={index()}
              isLast={index() === last()}
              size={size()}
            />
          )}
        </For>
      </ol>
    </nav>
  );
}
