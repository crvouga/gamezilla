import type { JSX } from '@solidjs/web';
import { createEffect } from 'solid-js';
import { PendingNavigationContext } from '../pending-navigation';
import { createPendingNavigation } from '../pending-navigation-state';

/** State lives above route outlets so a blocked departure keeps their owner alive. */
export function PendingNavigationProvider(props: {
  children: JSX.Element;
}): JSX.Element {
  const navigation = createPendingNavigation();
  createEffect(
    () => navigation.blocked(),
    (blocked) => {
      if (!blocked) return undefined;
      const beforeUnload = (event: BeforeUnloadEvent): void => {
        if (navigation.pendingOperations().length > 0) event.preventDefault();
      };
      window.addEventListener('beforeunload', beforeUnload);
      return () => window.removeEventListener('beforeunload', beforeUnload);
    }
  );
  return (
    <PendingNavigationContext value={navigation}>
      {props.children}
    </PendingNavigationContext>
  );
}
