import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { ElementHandle } from './element-handle';
import { createElementHandle } from './element-handle';
import { observeElementResize } from './observe-element-resize';

export type MeasureTarget = ElementHandle<'measure'>;

export type Measure = {
  readonly target: MeasureTarget;
  readonly width: Accessor<number>;
  readonly height: Accessor<number>;
};

export const ELEMENT_LAYOUT_EVENT = 'ui-testing:element-layout';

export function createMeasure(): Measure {
  const source = createElementHandle<'measure'>();
  const [width, setWidth] = createSignal(0);
  const [height, setHeight] = createSignal(0);
  createEffect(source.element, (element) => {
    if (element === undefined) return undefined;
    const read = (): void => {
      const rect = element.getBoundingClientRect();
      setWidth(Math.floor(rect.width));
      setHeight(Math.floor(rect.height));
    };
    read();
    element.addEventListener(ELEMENT_LAYOUT_EVENT, read);
    const stop = observeElementResize(element, read);
    return () => {
      element.removeEventListener(ELEMENT_LAYOUT_EVENT, read);
      stop();
    };
  });
  return { target: source.handle, width, height };
}
