import type { VirtualListViewport } from '@pkgs/ui-root-shared-ts/virtual-list-types';
import type { JSX } from '@solidjs/web';
import { createContext, untrack, useContext } from 'solid-js';

const TestViewportContext = createContext<VirtualListViewport | null>(null);

export function TestViewportProvider(props: {
  readonly value: VirtualListViewport;
  readonly children: JSX.Element;
}): JSX.Element {
  const val = untrack(() => props.value);
  return (
    <TestViewportContext value={val}>{props.children}</TestViewportContext>
  );
}

export function useTestViewport(): VirtualListViewport | null {
  return useContext(TestViewportContext);
}
