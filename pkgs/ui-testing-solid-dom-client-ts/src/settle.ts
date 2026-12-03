import { flush } from 'solid-js';

export function settle(): void {
  flush();
}

export function dispatchSettled(target: EventTarget, event: Event): void {
  target.dispatchEvent(event);
  settle();
}
