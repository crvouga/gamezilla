import type { JSX } from '@solidjs/web';
import { SyncEngineBoot } from './sync-engine-boot';

export function AppLocalDatabaseProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return <SyncEngineBoot>{props.children}</SyncEngineBoot>;
}
