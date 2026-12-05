import { releaseWebFocus } from '@pkgs/ui-root-shared-ts/release-web-focus';
import { useOptionalRouter } from './app-router/index';
import type { ScreenBaseBreadcrumb } from './screen-base-types';

export type BreadcrumbClickResolver = (
  crumb: ScreenBaseBreadcrumb
) => (() => void) | undefined;

export function useBreadcrumbClick(
  navigation: 'back' | 'ancestor' = 'back'
): BreadcrumbClickResolver {
  const router = useOptionalRouter();
  return (crumb) => {
    if (crumb.onClick !== undefined) return crumb.onClick;
    const href = crumb.href;
    if (href === undefined) return undefined;
    return () => {
      if (router === undefined)
        throw new Error('Breadcrumb href requires AppRouterProvider');
      releaseWebFocus();
      if (navigation === 'ancestor') router.push(href);
      else if (router.canGoBack()) router.back();
      else router.replace(href, { transition: 'backward' });
    };
  };
}
