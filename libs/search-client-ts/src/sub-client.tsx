import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { SearchArt } from '@pkgs/ui-root-client-ts/illustration';

const SearchScreen = deferredComponent(() => import('./search'));

function searchTabLabel(): string {
  const { t } = useLingui();
  return t`Search`;
}

export const SEARCH_CLIENT = defineSubClient({
  name: 'search',
  routes: [{ path: '/search', tab: true, component: SearchScreen }],
  tabs: [
    {
      name: 'Search',
      href: '/search',
      order: 1,
      label: searchTabLabel,
      Icon: SearchArt,
      testID: Handles.tabSearch,
    },
  ],
});
