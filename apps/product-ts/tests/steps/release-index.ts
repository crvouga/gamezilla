// @io-wall-ok network
import '@libs/runtime-harness-ts/journeys.steps';
import '@libs/runtime-harness-ts/quoridor-journey.steps';
import './battleship.steps';
import './release-sokoban-recovery';
import './bug-reports.steps';
import './connect-four.steps';
import './quoridor.steps';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { readManifest, STACK_MANIFEST_ENV } from '../../scripts/manifest';
import { useLiveWorld } from './live-world';
import { registerReleaseBillingPages } from './release-billing-pages';

const manifest = readManifest(
  present(process.env[STACK_MANIFEST_ENV], STACK_MANIFEST_ENV)
);

registerReleaseBillingPages(manifest.billingOrigin);
useLiveWorld({
  webOrigin: manifest.webOrigin,
  apiOrigin: manifest.apiOrigin,
  googleAuthorizationOrigin: manifest.idpOrigins.google,
  oauthCallbackOrigin: manifest.apiOrigin,
  http: createGlobalHttpClient(),
});
