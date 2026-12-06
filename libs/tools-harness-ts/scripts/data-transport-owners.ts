import type { DataTransportOwner } from './data-boundaries';

export const DATA_TRANSPORT_PACKAGES: readonly string[] = [
  'pkgs/sync-engine-client-ts',
];

const WALL =
  'wall that turns the one global fetch into the injected HttpClient';
const AUTH_PORT = 'identity port adapter: sign-in, refresh and session tokens';
const TOOLING =
  'operator tooling that calls a vendor API; never ships to a client';
const TELEMETRY = 'delivers telemetry or diagnostics; carries no feature data';
const ROOM = 'room socket or admission; tick-rate gameplay, not synced rows';
const INJECTED =
  'package-level client that only calls the HttpClient it is constructed with; callers see a typed port, never a URL';
const AUDIO = 'streams audio bytes; authorization stays with the caller';

export const DATA_TRANSPORT_OWNERS: readonly DataTransportOwner[] = [
  {
    path: 'libs/billing-shared-ts/src/plus-membership-offer.ts',
    category: 'PROVIDER_INGRESS',
    reason:
      'names the webhook path the provider calls; the callback route is the only ingress',
  },
  {
    path: 'libs/billing-shared-ts/src/sync-billing-offer.ts',
    category: 'PROVIDER_INGRESS',
    reason:
      'operator tooling that publishes the offer to the provider catalog; never ships to a client',
  },
  {
    path: 'apps/product-client-ts/src/main.tsx',
    category: 'ENGINE_TRANSPORT',
    reason: WALL,
  },
  {
    path: 'apps/product-client-ts/src/boot-main.ts',
    category: 'OBSERVABILITY',
    reason: 'startup bug-report endpoint before the app exists',
  },
  {
    path: 'apps/product-ts/src/browser-network-evidence.ts',
    category: 'OBSERVABILITY',
    reason: 'records which /api requests a verified browser made as evidence',
  },
  {
    path: 'apps/product-ts/src/cross-origin-fetch.ts',
    category: 'CONNECTIVITY_PROBE',
    reason:
      'live-journey device transport that reaches the stack under verification across origins',
  },
  {
    path: 'apps/product-ts/src/live-browser.ts',
    category: 'CONNECTIVITY_PROBE',
    reason: 'live-journey driver that waits on /api/health of the stack',
  },
  {
    path: 'apps/product-ts/src/main.tsx',
    category: 'ENGINE_TRANSPORT',
    reason: WALL,
  },
  {
    path: 'apps/product-ts/src/root.ts',
    category: 'OBSERVABILITY',
    reason: 'startup bug-report endpoint before the app exists',
  },
  {
    path: 'apps/product-ts/src/worker.ts',
    category: 'PROVIDER_INGRESS',
    reason: 'edge Worker entry that routes /api requests to the API handler',
  },
  {
    path: 'libs/app-env-client-ts/src/client-env-context.tsx',
    category: 'ENGINE_TRANSPORT',
    reason: 'installs the one HttpClient the engine and every port share',
  },
  {
    path: 'libs/app-root-client-ts/src/app-services-provider.tsx',
    category: 'BINARY_TRANSFER',
    reason: 'hands the authenticated fetch to the speech client',
  },
  {
    path: 'libs/app-root-client-ts/src/start-browser-observability.ts',
    category: 'OBSERVABILITY',
    reason: 'builds the telemetry endpoint URLs for the browser exporters',
  },
  {
    path: 'libs/app-root-client-ts/src/refresh-startup-modules.ts',
    category: 'INJECTED_CLIENT',
    reason:
      'reloads the application code modules through the fetch it is handed; carries no feature data',
  },
  {
    path: 'apps/product-ts/src/asset-fallback.ts',
    category: 'INJECTED_CLIENT',
    reason:
      'serves static application assets through the asset binding it is handed; carries no feature data',
  },
  {
    path: 'libs/app-root-client-ts/src/offline-client-env.ts',
    category: 'CONNECTIVITY_PROBE',
    reason: 'bounds every request by a deadline while the origin is down',
  },
  {
    path: 'libs/app-root-client-ts/src/wall-client-env.ts',
    category: 'ENGINE_TRANSPORT',
    reason:
      'composes the origin-aware HttpClient, the health probe and the live-update socket the engine hydrates over',
  },
  {
    path: 'libs/app-root-shared-ts/src/auth-provider.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'libs/app-root-shared-ts/src/create-authenticated-fetch.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: 'attaches the session credentials to the shared fetch',
  },
  {
    path: 'libs/app-root-shared-ts/src/is-api-request-path.ts',
    category: 'CONNECTIVITY_PROBE',
    reason: 'tells an API request from a static asset request',
  },
  {
    path: 'libs/auth-client-ts/src/auth-bridge.tsx',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'libs/auth-client-ts/src/use-identity-refresh.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'libs/auth-shared-ts/src/client-request-auth.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: 'builds the credential headers every authenticated request carries',
  },
  {
    path: 'libs/auth-shared-ts/src/ensure-anon-auth-fetch.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: 'creates the anonymous identity before any query can run',
  },
  {
    path: 'libs/auth-shared-ts/src/refresh-auth-fetch.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: 'refreshes the session token before any query can run',
  },
  {
    path: 'libs/auth-shared-ts/src/synthetic-device.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: 'marks a monitor device synthetic at identity bootstrap',
  },
  {
    path: 'libs/db-shared-ts/src/cli-io.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/observability-shared-ts/src/route-groups.ts',
    category: 'OBSERVABILITY',
    reason: 'names the route groups telemetry is aggregated by',
  },
  {
    path: 'libs/observatory-client-ts/src/live-report-client.ts',
    category: 'OBSERVABILITY',
    reason: 'streams the live-session report an operator watches',
  },
  {
    path: 'libs/observatory-client-ts/src/live-session-reporter.tsx',
    category: 'OBSERVABILITY',
    reason: 'reports the live session and ends it when the page is discarded',
  },
  {
    path: 'libs/room-app-shared-ts/src/create-room-service.ts',
    category: 'ROOM_BOUNDARY',
    reason: 'forwards a room request to the room Durable Object',
  },
  {
    path: 'libs/infra-shared-ts/src/planetscale-backups.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/infra-shared-ts/src/worker-state.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/cf-account-id.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/cf-api-token.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/cli-io.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/cloudflare.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/feedback-secrets.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/google-oauth-client.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/tts-secrets.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/secrets-shared-ts/src/turbo-token.ts',
    category: 'PROVIDER_INGRESS',
    reason: TOOLING,
  },
  {
    path: 'libs/spaces-client-ts/src/room-transport-factory.tsx',
    category: 'ROOM_BOUNDARY',
    reason: ROOM,
  },
  {
    path: 'libs/spaces-client-ts/src/space-room-admission.ts',
    category: 'ROOM_BOUNDARY',
    reason: ROOM,
  },
  {
    path: 'libs/spaces-client-ts/src/wall-room-transport.ts',
    category: 'ROOM_BOUNDARY',
    reason: ROOM,
  },
  {
    path: 'libs/spaces-shared-ts/src/space-room-url.ts',
    category: 'ROOM_BOUNDARY',
    reason: ROOM,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/auth-client-http.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/auth-client-linking.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/auth-client-oauth.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/create-inhouse-auth-client.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/email-link-auth-client.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/in-process-open-auth-session.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/auth-inhouse-client-ts/src/sign-out-revocations.ts',
    category: 'AUTH_BOOTSTRAP',
    reason: AUTH_PORT,
  },
  {
    path: 'pkgs/feedback-client-ts/src/debug-recording.ts',
    category: 'OBSERVABILITY',
    reason: 'records the requests a bug report attaches',
  },
  {
    path: 'pkgs/feedback-client-ts/src/sender.ts',
    category: 'OBSERVABILITY',
    reason: 'sends a bug report',
  },
  {
    path: 'pkgs/feedback-client-ts/src/wall-browser.ts',
    category: 'OBSERVABILITY',
    reason: WALL,
  },
  {
    path: 'pkgs/feedback-client-ts/src/wall.ts',
    category: 'OBSERVABILITY',
    reason: WALL,
  },
  {
    path: 'pkgs/matchmaking-root-client-ts/src/client.ts',
    category: 'INJECTED_CLIENT',
    reason: INJECTED,
  },
  {
    path: 'pkgs/observability-root-client-ts/src/browser.ts',
    category: 'OBSERVABILITY',
    reason: TELEMETRY,
  },
  {
    path: 'pkgs/observability-root-client-ts/src/experience-requests.ts',
    category: 'OBSERVABILITY',
    reason: TELEMETRY,
  },
  {
    path: 'pkgs/observability-root-client-ts/src/http-span-exporter.ts',
    category: 'OBSERVABILITY',
    reason: TELEMETRY,
  },
  {
    path: 'pkgs/tts-root-client-ts/src/solid.tsx',
    category: 'BINARY_TRANSFER',
    reason: AUDIO,
  },
  {
    path: 'pkgs/tts-root-client-ts/src/tts-client.ts',
    category: 'BINARY_TRANSFER',
    reason: AUDIO,
  },
];
