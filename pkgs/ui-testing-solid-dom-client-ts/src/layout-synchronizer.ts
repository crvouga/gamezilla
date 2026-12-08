import { MULTI_APP_ACTOR_FRAME } from '@pkgs/ui-testing-solid-dom-shared-ts/snapshot-frame';
import { layoutDomTree } from './dom-tree-layout';

function containerFrame(root: HTMLElement): {
  readonly width: number;
  readonly height: number;
} {
  const width = Number.parseFloat(root.style.width);
  const height = Number.parseFloat(root.style.height);
  return {
    width:
      Number.isFinite(width) && width > 0 ? width : MULTI_APP_ACTOR_FRAME.width,
    height:
      Number.isFinite(height) && height > 0
        ? height
        : MULTI_APP_ACTOR_FRAME.height,
  };
}

export function createLayoutSynchronizer(container: () => HTMLElement | null) {
  let watched: HTMLElement | null = null;
  let dirty = true;
  let lastWidth = -1;
  let lastHeight = -1;
  const observer = new MutationObserver(() => {
    dirty = true;
  });
  return {
    sync() {
      const root = container();
      if (root === null) return;
      if (root !== watched) {
        observer.disconnect();
        watched = root;
        dirty = true;
        observer.observe(root, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['class', 'style', 'hidden'],
        });
      }
      if (observer.takeRecords().length > 0) dirty = true;
      const frame = containerFrame(root);
      if (frame.width !== lastWidth || frame.height !== lastHeight) {
        dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      lastWidth = frame.width;
      lastHeight = frame.height;
      layoutDomTree(root, frame);
    },
    close() {
      observer.disconnect();
      watched = null;
    },
  };
}
