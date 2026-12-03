import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';

import { RouteStub } from './route-stub';

export default function NotFoundStub(): JSX.Element {
  return (
    <RouteStub
      screenId="not-found"
      title={<Trans>Page not found</Trans>}
      notFound
    />
  );
}
