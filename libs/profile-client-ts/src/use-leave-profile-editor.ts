import { useBreadcrumbNav } from '@pkgs/ui-root-client-ts/use-breadcrumb-nav';

/**
 * Leave a profile editor (`/profile/handle`, `/profile/avatar`): back the way
 * the person came, or to Edit profile when the editor was opened by its
 * address and the app has no screen behind it.
 */
export function useLeaveProfileEditor(): () => void {
  return useBreadcrumbNav()('/profile/edit');
}
