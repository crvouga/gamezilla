import '../fonts';
import '../application.css';
import type { JSX } from '@solidjs/web';
import { renderApplication } from '../render-application';

export type MountOptions = {
  readonly rootId?: string | undefined;
  readonly onPageHide?: (() => void) | undefined;
};

const DEFAULT_ROOT_ID = 'root';

export function mountApplication(
  root: () => JSX.Element,
  options: MountOptions = {}
): () => void {
  const rootId = options.rootId ?? DEFAULT_ROOT_ID;
  const host = document.getElementById(rootId);
  if (host === null) {
    throw new Error(`mountApplication: no #${rootId} element on the page`);
  }
  host.replaceChildren();
  const dispose = renderApplication(root, host);
  const onPageHide = options.onPageHide;
  if (onPageHide === undefined) return dispose;
  window.addEventListener('pagehide', onPageHide);
  return () => {
    window.removeEventListener('pagehide', onPageHide);
    dispose();
  };
}
