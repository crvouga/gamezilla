import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import type { CatalogueSourceUpload } from './catalogue-load-client';
import type { CatalogueSourceStatus } from './catalogue-load-places';

export type CatalogueSourceView = {
  readonly status: CatalogueSourceStatus;
  readonly filename: string | null;
  readonly chosen: string | null;
  readonly checkError: string | null;
  readonly saveError: string | null;
  readonly upload: CatalogueSourceUpload | null;
};

export type CatalogueLoadFrameView =
  | { readonly kind: 'embedded' }
  | {
      readonly kind: 'routed';
      readonly parent: { readonly name: JSX.Element; readonly href: Href };
      readonly onBack: () => void;
    };

export type CatalogueLoadStopKind = 'saving' | 'loading';
