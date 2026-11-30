import type { ElementHandle } from './element-handle';
import { createElementHandle } from './element-handle';
import { dropFocus, moveFocus } from './move-focus';

export type FocusTarget = ElementHandle<'focus'>;

export type FocusOptions = {
  readonly preventScroll?: boolean | undefined;
};

export type FocusHandle = {
  readonly target: FocusTarget;
  readonly focus: (options?: FocusOptions) => boolean;
  readonly blur: () => void;
  readonly mounted: () => boolean;
};

export function createFocusTarget(): FocusHandle {
  const source = createElementHandle<'focus'>();
  return {
    target: source.handle,
    focus(options) {
      const element = source.current();
      if (element === undefined) return false;
      moveFocus(element, { preventScroll: options?.preventScroll === true });
      return true;
    },
    blur() {
      dropFocus(source.current());
    },
    mounted: () => source.element() !== undefined,
  };
}
