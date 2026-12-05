import type { Href } from '@pkgs/ui-root-shared-ts/href';
import { releaseWebFocus } from '@pkgs/ui-root-shared-ts/release-web-focus';
import { useRouter } from './app-router/index';

export function useBreadcrumbNav(): (fallbackHref: Href) => () => void {
  const router = useRouter();
  return (fallbackHref) => () => {
    releaseWebFocus();
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(fallbackHref, { transition: 'backward' });
  };
}
