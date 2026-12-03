import type { ElementLayout, GestureOptions, TapPosition } from './driver';
import type { KeyPhase } from './keys';

export type HostNode = unknown;

export interface RenderedApp {
  activate?(): void | Promise<void>;

  query(testId: string): HostNode | null;

  queryWithin(parent: HostNode, testId: string): HostNode | null;

  isVisible(element: HostNode): boolean;

  getText(element: HostNode): string | null;

  getAttribute(element: HostNode, name: string): string | null;

  tap(element: HostNode): Promise<void>;

  tapAt(
    element: HostNode,
    position: TapPosition,
    options?: GestureOptions
  ): Promise<void>;

  drag(
    element: HostNode,
    from: TapPosition,
    to: TapPosition,
    options?: GestureOptions
  ): Promise<void>;

  layout(element: HostNode): Promise<ElementLayout | null>;

  typeText(element: HostNode, text: string): Promise<void>;

  clearText(element: HostNode): Promise<void>;

  pressKey(domKey: string, target?: HostNode, phase?: KeyPhase): Promise<void>;

  scroll(
    element: HostNode,
    direction: 'up' | 'down' | 'left' | 'right',
    amount: number
  ): Promise<void>;

  unmount(): void | Promise<void>;

  snapshotHtml?(options?: {
    readonly stylesheetHref?: string;
  }): string | undefined;
}
