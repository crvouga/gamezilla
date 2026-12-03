import type { SubTab } from '@libs/sub-client-ts/client';
import { type Accessor, createMemo } from 'solid-js';

import { useAppSubs } from './app-subs-context';

export type AppTabSpec = {
  readonly name: string;
  readonly href: string;
  readonly label: string;
  readonly Icon: SubTab['Icon'];
  readonly testID: string;
  readonly alsoActiveUnder?: readonly string[] | undefined;
  readonly showInSpaceBar?: boolean | undefined;
};

export function useAppTabs(): Accessor<readonly AppTabSpec[]> {
  const subs = useAppSubs();
  return createMemo(() =>
    subs.tabs.map((tab) => ({
      name: tab.name,
      href: tab.href,
      label: tab.label(),
      Icon: tab.Icon,
      testID: tab.testID,
      alsoActiveUnder: tab.alsoActiveUnder,
      showInSpaceBar: tab.showInSpaceBar,
    }))
  );
}
