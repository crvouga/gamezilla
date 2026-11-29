import type { DriverNode } from '@pkgs/ui-testing-root-shared-ts/driver';

export type RegionMarkers = Readonly<Record<string, string>>;
export type VisibleRegion = (
  origin: string,
  markers: RegionMarkers
) => Promise<string | null>;

type Document = {
  readonly url: string;
  readonly loading: boolean;
  readonly navigation: number;
};

type DomQuery = (
  method: 'DOM.getDocument' | 'DOM.querySelector',
  params: { readonly nodeId: number; readonly selector?: string }
) => Promise<{ root?: { nodeId: number }; nodeId?: number }>;

/** Keep a test id inside one attribute selector. This package runs without DOM. */
function attributeValue(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

/**
 * Whether the document contains one control with this test id.
 * `DOM.querySelector` reads the tree; it does not run the page's scripts.
 */
export function chromeExposedControl(cdp: DomQuery) {
  return async (testId: string) => {
    const document = await cdp('DOM.getDocument', { nodeId: 0 });
    const root = document.root?.nodeId;
    if (root === undefined) return false;
    const found = await cdp('DOM.querySelector', {
      nodeId: root,
      selector: `[data-testid="${attributeValue(testId)}"]`,
    });
    return (found.nodeId ?? 0) !== 0;
  };
}

/** Exactly one visible form in the identified document determines its next action. */
export function documentMarker(
  get: (id: string) => Pick<DriverNode, 'isVisible'>
) {
  return async (markers: RegionMarkers) => {
    let found: string | null = null;
    for (const id of Object.values(markers)) {
      if (!(await get(id).isVisible())) continue;
      if (found !== null) return null;
      found = id;
    }
    return found;
  };
}

/** Navigation can start while a document read is queued or in flight. */
export function visibleDocumentRegion(
  document: () => Document,
  read: (markers: RegionMarkers) => Promise<string | null>
): VisibleRegion {
  return async (origin, markers) => {
    const before = document();
    if (before.loading || URL.parse(before.url)?.origin !== origin) return null;
    const marker = await read(markers);
    const after = document();
    return !after.loading &&
      before.navigation === after.navigation &&
      before.url === after.url
      ? marker
      : null;
  };
}
