import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { createRenderEffect, onCleanup, untrack } from 'solid-js';

export type DataSetProps = {
  /**
   * More `data-*` attributes, keyed without the prefix
   * (`{ 'inbox-state': 'waiting' }`). The test id is `testId`.
   */
  dataSet?: ComponentDataSet | undefined;
};

const NO_DATA_SET = (): void => undefined;

function attributesOf(
  set: ComponentDataSet | undefined
): ReadonlyMap<string, string> {
  const attributes = new Map<string, string>();
  if (set === undefined) return attributes;
  for (const [key, value] of Object.entries(set)) {
    attributes.set(`data-${key}`, value);
  }
  return attributes;
}

export function bindDataSet(
  host: DataSetProps
): (element: HTMLElement) => void {
  if (!untrack(() => 'dataSet' in host)) return NO_DATA_SET;
  let element: HTMLElement | undefined;
  let wanted: ReadonlyMap<string, string> = new Map();
  let written: ReadonlyMap<string, string> = new Map();
  const sync = (): void => {
    const target = element;
    if (target === undefined) return;
    for (const name of written.keys()) {
      if (!wanted.has(name)) target.removeAttribute(name);
    }
    for (const [name, value] of wanted) target.setAttribute(name, value);
    written = wanted;
  };
  createRenderEffect(() => {
    wanted = attributesOf(host.dataSet);
    return wanted;
  }, sync);
  onCleanup(() => {
    wanted = new Map();
    sync();
  });
  return (target) => {
    element = target;
    sync();
  };
}
