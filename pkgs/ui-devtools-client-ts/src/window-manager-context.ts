import type {
  WindowLayout,
  WindowLayoutCommand,
} from '@pkgs/ui-devtools-shared-ts/window-layout';
import type { OverflowMenuAction } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { type Accessor, createContext, useContext } from 'solid-js';
import type { WindowDragController } from './window-manager-drag';
import type { WindowPanel } from './window-manager-types';

export type WindowManagerApi = {
  readonly layout: Accessor<WindowLayout>;
  readonly panel: (id: string) => WindowPanel | undefined;
  readonly closed: Accessor<readonly WindowPanel[]>;
  readonly compact: Accessor<boolean>;
  readonly dispatch: (
    command: WindowLayoutCommand,
    options?: { readonly focus?: boolean | undefined }
  ) => void;
  readonly drag: WindowDragController;
  readonly bounds: () => DOMRect | undefined;
  readonly tabId: (panel: string) => string;
  readonly panelId: (panel: string) => string;
  readonly hintId: string;
  readonly registerTab: (panel: string, element: HTMLElement) => void;
  readonly focusPanel: (panel: string) => void;
  readonly menuActions: Accessor<readonly OverflowMenuAction[]>;
};

export const WindowManagerContext = createContext<WindowManagerApi | null>(
  null
);

export function useWindowManager(): WindowManagerApi {
  const api = useContext(WindowManagerContext);
  if (api === null)
    throw new Error('Window manager parts render inside a WindowManager');
  return api;
}
