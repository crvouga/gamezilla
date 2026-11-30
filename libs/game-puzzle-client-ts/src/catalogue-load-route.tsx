import type { CatalogueSourceOffer } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';
import { catalogueLoadClient } from './catalogue-load';
import type { CatalogueLoadCopy } from './catalogue-load-client';
import { CatalogueLoadScreen } from './catalogue-load-screen';

/** The loader of a game's catalogue file, as a page under administration. */
export function CatalogueLoadRoute(props: {
  readonly offer: CatalogueSourceOffer;
  readonly copy: CatalogueLoadCopy;
  readonly administration: Href;
}): JSX.Element {
  // One game's loader for the life of the page.
  const client = untrack(() => catalogueLoadClient(props.offer, props.copy));
  return (
    <CatalogueLoadScreen
      client={client}
      frame={{
        kind: 'route',
        parent: {
          name: <Trans>Administration</Trans>,
          href: props.administration,
        },
      }}
    />
  );
}
