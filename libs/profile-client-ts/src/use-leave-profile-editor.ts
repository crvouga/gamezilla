import { useBreadcrumbNav } from '@pkgs/ui-root-client-ts/use-breadcrumb-nav';

export function useLeaveProfileEditor(): () => void {
  return useBreadcrumbNav()('/profile/edit');
}
