/** @jsxImportSource @solidjs/web */

import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId, Show } from 'solid-js';
import { ActionBar } from '../action-bar/index';
import { useActionBarChrome } from '../action-bar-chrome';
import { usePublishScreenNavigation } from '../app-frame-chrome/index';
import { ContentEdgePaddingProvider } from '../content-edge-padding/index';
import {
  buildBodyContentProps,
  hasScreenBaseActions,
  lastBreadcrumbTitle,
  partitionScreenBaseActions,
} from '../screen-base-logic';
import type { ScreenBasePrimaryActionRender } from '../screen-base-primary-action/index';
import {
  primaryActionVisible,
  ScreenBasePrimaryButton,
  WithScreenBasePrimaryAction,
} from '../screen-base-primary-action/index';
import type { ScreenBaseProps } from '../screen-base-types';
import { ScreenBreadcrumbTrail } from '../screen-breadcrumb-trail/index';
import { useScreenFocus } from '../screen-focus/index';
import { ScreenTitleProvider } from '../screen-title-context/index';
import { ScrollView } from '../scroll-view/index';
import { useScreenMeasure } from '../use-screen-measure';

type BodyProps = Pick<
  ScreenBaseProps,
  'content' | 'footer' | 'bottomBar' | 'measure'
> & {
  scroll: boolean;
};

function WidePageHeader(
  props: ScreenBaseProps & {
    primary: ScreenBasePrimaryActionRender | undefined;
    /** The app bar shows this subscreen's trail and heading. */
    trailInBar: boolean;
  }
): JSX.Element {
  const chrome = useActionBarChrome();
  const partition = createMemo(() =>
    partitionScreenBaseActions(props.actions ?? [])
  );
  const measure = useScreenMeasure(() => props.measure);
  const showsTrail = () =>
    !props.trailInBar &&
    props.titlePlacement !== 'content' &&
    props.breadcrumbs.length > 0;
  // Actions sit on the title's line: centered on a lone title, at the foot
  // of a trail whose ancestors sit above the title.
  const ancestorsAbove = () => showsTrail() && props.breadcrumbs.length > 1;
  return (
    <header
      class={[
        'box flex-row gap-3 shrink-0 min-h-13 pt-2 pb-4',
        {
          'w-full': props.measure !== undefined,
          'items-end': ancestorsAbove(),
          'items-center': !ancestorsAbove(),
        },
      ]}
      style={{ 'max-width': measure().maxWidth }}
      data-component="ScreenBaseHeader"
    >
      {props.leading}
      {/* The trail takes the row's room up to the actions, so a long title
          uses the width before it ends in an ellipsis; without a trail a
          spacer keeps the actions at the end. */}
      <Show
        when={showsTrail()}
        fallback={<div class="box flex-1" aria-hidden="true" />}
      >
        <ScreenBreadcrumbTrail breadcrumbs={props.breadcrumbs} />
      </Show>
      {/* Centered on the title's line. */}
      <div
        class="box flex-row items-center gap-3"
        data-component="ScreenBaseHeaderActions"
      >
        <Show when={hasScreenBaseActions(partition())}>
          <ActionBar
            items={partition().iconItems}
            textActions={partition().textActions}
            buttonSize={chrome().buttonSize}
            gap={chrome().gap}
            slotWidth={chrome().slotWidth}
            showInlineLabels
            renderMenu={props.renderActionsMenu}
            overflowDataSet={{ testid: 'header-overflow-menu' }}
          />
        </Show>
        <Show when={primaryActionVisible(props.primary) ? props.primary : null}>
          {(primary) => <ScreenBasePrimaryButton render={primary()} />}
        </Show>
      </div>
    </header>
  );
}

function WidePinnedFooter(props: { children: JSX.Element }): JSX.Element {
  return (
    <div class="box pt-3 mt-3" data-component="ScreenFooter">
      {props.children}
    </div>
  );
}

function WideBodyContent(props: BodyProps): JSX.Element {
  return (
    <>
      {props.content(buildBodyContentProps(props.scroll, undefined))}
      <Show when={props.footer}>
        {(footer) => <WidePinnedFooter>{footer()}</WidePinnedFooter>}
      </Show>
      <Show when={props.bottomBar}>
        {(bottomBar) => (
          <div class="box mt-3" data-component="ScreenBottomBar">
            {bottomBar()}
          </div>
        )}
      </Show>
    </>
  );
}

function WideCanvasBody(props: BodyProps): JSX.Element {
  const measure = useScreenMeasure(() => props.measure);
  const inner = (
    <ContentEdgePaddingProvider step={0}>
      <WideBodyContent {...props} />
    </ContentEdgePaddingProvider>
  );
  return (
    <Show
      when={props.scroll}
      fallback={
        <div
          class={[
            'box flex-1 min-h-0 gap-2',
            { 'w-full': props.measure !== undefined },
          ]}
          style={{ 'max-width': measure().maxWidth }}
        >
          {inner}
        </div>
      }
    >
      <ScrollView
        grow
        fill
        paddingBottom="xl"
        dataSet={{ component: 'ScreenBodyScroll' }}
      >
        <div class={['box gap-2', { grow: props.measure === 'full' }]}>
          {inner}
        </div>
      </ScrollView>
    </Show>
  );
}

function WideShell(
  props: ScreenBaseProps & {
    primary: ScreenBasePrimaryActionRender | undefined;
  }
): JSX.Element {
  const body = (): JSX.Element => (
    <WideCanvasBody
      scroll={props.scroll === true}
      content={props.content}
      footer={props.footer}
      bottomBar={props.bottomBar}
      measure={props.measure}
    />
  );
  const titleId = createUniqueId();
  const titleInContent = () => props.titlePlacement === 'content';
  // On a subscreen the app bar draws the trail, the page heading included,
  // unless the screen's content holds its heading.
  const shellNavigation = usePublishScreenNavigation(
    () => props.breadcrumbs,
    titleInContent() ? undefined : titleId
  );
  const trailInBar = () => shellNavigation() && props.breadcrumbs.length > 1;
  const labelledByBar = () => trailInBar() && !titleInContent();
  const hasLocalActions = () =>
    (props.actions?.length ?? 0) > 0 ||
    props.leading !== undefined ||
    primaryActionVisible(props.primary);
  let root: HTMLDivElement | undefined;
  useScreenFocus(
    () => root,
    () => props.screenId
  );
  return (
    <div
      ref={root}
      class="box flex-1 min-h-0 gap-2"
      // Named by the heading the app bar holds: a region, since a plain
      // container cannot carry a name.
      role={labelledByBar() ? 'region' : undefined}
      aria-labelledby={labelledByBar() ? titleId : undefined}
      {...dataAttrs({
        component: 'ScreenBase',
        mode: 'wide',
        ...props.dataSet,
        screen: props.screenId,
      })}
    >
      <Show when={(!titleInContent() && !trailInBar()) || hasLocalActions()}>
        <WidePageHeader {...props} trailInBar={trailInBar()} />
      </Show>
      {body()}
    </div>
  );
}

/**
 * Wide `ScreenBase`: page header row (breadcrumb trail + `ActionBar` +
 * primary `Button`, at least 52px) and a flat canvas body whose left edge is
 * the page header's, so content lines up under the title. A screen with a
 * `measure` holds its header to that centered column too: a scrolling body
 * centers its `ScreenColumn` inside a scroller that still spans the frame
 * (the scrollbar stays at the edge); a fixed body is itself held to the
 * column. Lives inside `AppFrame`; with screen navigation on, a subscreen's
 * trail and heading move into the `AppBar` (`usePublishScreenNavigation`).
 */
export function ScreenBaseWide(props: ScreenBaseProps): JSX.Element {
  // Resolve JSX labels once under the screen's providers, before chrome reads them.
  const breadcrumbs = createMemo(() =>
    props.breadcrumbs.map((crumb) => ({ ...crumb }))
  );
  return (
    <WithScreenBasePrimaryAction config={props.primaryAction}>
      {(primary) => (
        <Show
          when={props.largeTitle === true}
          fallback={
            <WideShell
              {...props}
              breadcrumbs={breadcrumbs()}
              primary={primary}
            />
          }
        >
          <ScreenTitleProvider title={lastBreadcrumbTitle(breadcrumbs())}>
            <WideShell
              {...props}
              breadcrumbs={breadcrumbs()}
              primary={primary}
            />
          </ScreenTitleProvider>
        </Show>
      )}
    </WithScreenBasePrimaryAction>
  );
}
