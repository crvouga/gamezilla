import type axeCore from 'axe-core';

declare global {
  var axe: typeof axeCore;
}

export function messageKeyOf(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || !('messageKey' in data))
    return undefined;
  return typeof data.messageKey === 'string' ? data.messageKey : undefined;
}

export function markStorybookHighlightReady(): void {
  Object.assign(globalThis, { __STORYBOOK_HIGHLIGHT_INITIALIZED: true });
}
