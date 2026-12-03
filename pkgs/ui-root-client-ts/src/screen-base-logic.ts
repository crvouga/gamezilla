import type { JSX } from '@solidjs/web';
import type {
  ActionBarItem,
  ActionBarTextAction,
  ScreenBaseActionLike,
} from './action-bar-logic';
import { screenBaseActionToActionBarItem } from './action-bar-logic';
import type {
  BodyContentProps,
  ScreenBaseAction,
  ScreenBaseActionType,
  ScreenBaseBreadcrumb,
} from './screen-base-types';
import type { ScreenTitleScrollProps } from './use-screen-title-scroll';

export type ScreenBaseActionIntent = 'primary' | 'danger' | 'neutral';

export function screenBaseActionIntent(
  type: ScreenBaseActionType
): ScreenBaseActionIntent {
  switch (type) {
    case 'submit':
      return 'primary';
    case 'destructive':
      return 'danger';
    default:
      return 'neutral';
  }
}

export type ScreenBaseActionPartition = {
  iconItems: ActionBarItem[];
  textActions: ActionBarTextAction[];
};

export function partitionScreenBaseActions(
  actions: readonly ScreenBaseAction[]
): ScreenBaseActionPartition {
  const iconItems: ActionBarItem[] = [];
  const textActions: ActionBarTextAction[] = [];
  actions.forEach((action, index) => {
    const like: ScreenBaseActionLike = action;
    const iconItem = screenBaseActionToActionBarItem(like, `action-${index}`);
    if (iconItem !== null) {
      iconItems.push({ ...iconItem, trailing: action.trailing });
      return;
    }
    textActions.push({
      id: `text-action-${index}`,
      label: action.label,
      onClick: action.onClick,
      intent: screenBaseActionIntent(action.type),
      loading: action.loading ?? false,
      disabled: action.disabled ?? false,
      overflow: action.overflow,
      dataSet: action.dataSet,
    });
  });
  return { iconItems, textActions };
}

export function hasScreenBaseActions(
  partition: ScreenBaseActionPartition
): boolean {
  return partition.iconItems.length > 0 || partition.textActions.length > 0;
}

export function lastBreadcrumbTitle(
  breadcrumbs: readonly ScreenBaseBreadcrumb[]
): JSX.Element | undefined {
  return breadcrumbs[breadcrumbs.length - 1]?.name;
}

export function isNavigableBreadcrumb(crumb: ScreenBaseBreadcrumb): boolean {
  return crumb.onClick !== undefined || crumb.href !== undefined;
}

export type ScreenBaseHeaderLayout = {
  title: JSX.Element | undefined;
  backCrumb: ScreenBaseBreadcrumb | undefined;
  showBack: boolean;
};

export function deriveHeaderLayout(
  breadcrumbs: readonly ScreenBaseBreadcrumb[]
): ScreenBaseHeaderLayout {
  const backCrumb =
    breadcrumbs.length >= 2 ? breadcrumbs[breadcrumbs.length - 2] : undefined;
  return {
    title: lastBreadcrumbTitle(breadcrumbs),
    backCrumb,
    showBack: backCrumb !== undefined && isNavigableBreadcrumb(backCrumb),
  };
}

export type BreadcrumbTrail = {
  ancestors: ScreenBaseBreadcrumb[];
  current: ScreenBaseBreadcrumb | undefined;
};

export function splitBreadcrumbTrail(
  breadcrumbs: readonly ScreenBaseBreadcrumb[]
): BreadcrumbTrail {
  return {
    ancestors: breadcrumbs.slice(0, -1),
    current: breadcrumbs[breadcrumbs.length - 1],
  };
}

export function buildBodyContentProps(
  scroll: boolean,
  titleScroll: ScreenTitleScrollProps | undefined
): BodyContentProps {
  const bodyClass = scroll ? '' : 'flex-1 min-h-0';
  if (titleScroll === undefined) return { bodyClass };
  return { bodyClass, titleScroll };
}

export function bodyNeedsSafeBottom(p: {
  hasFooter: boolean;
  hasBottomBar: boolean;
}): boolean {
  return !(p.hasFooter || p.hasBottomBar);
}

export function bodyScrolledPastTop(p: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): boolean | undefined {
  if (p.scrollHeight <= p.clientHeight) return undefined;
  return p.scrollTop > 0;
}
