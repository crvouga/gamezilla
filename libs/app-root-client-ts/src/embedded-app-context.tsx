import type { JSX } from '@solidjs/web';
import { createContext, untrack, useContext } from 'solid-js';

const EmbeddedAppContext = createContext<boolean>(false);

export function EmbeddedAppProvider(props: {
  readonly embedded: boolean;
  readonly children: JSX.Element;
}): JSX.Element {
  const embedded = untrack(() => props.embedded);
  return (
    <EmbeddedAppContext value={embedded}>{props.children}</EmbeddedAppContext>
  );
}

export function useEmbeddedApp(): boolean {
  return useContext(EmbeddedAppContext);
}
