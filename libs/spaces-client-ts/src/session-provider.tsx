import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { LeaveSpaceModalProvider } from './leave-space-modal-provider';
import { SpaceGameSessionEffects } from './space-game-session-effects';
import { SpacePresenceProbe } from './space-presence-probe';
import { AppSpaceRoomsProvider } from './space-rooms-provider';
import { StopSpaceModalProvider } from './stop-space-modal-provider';

const MeetHostedSpaces = deferredComponent(
  () => import('./meet-hosted-spaces'),
  'MeetHostedSpaces',
  { fallback: () => null }
);

const ReconcileStoppedOpenSessions = deferredComponent(
  () => import('./reconcile-stopped-open-sessions'),
  'ReconcileStoppedOpenSessions',
  { fallback: () => null }
);

export default function SpacesSession(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <>
      <ReconcileStoppedOpenSessions />
      <AppSpaceRoomsProvider>
        <MeetHostedSpaces />
        <SpacePresenceProbe />
        <SpaceGameSessionEffects />
        <StopSpaceModalProvider>
          <LeaveSpaceModalProvider>{props.children}</LeaveSpaceModalProvider>
        </StopSpaceModalProvider>
      </AppSpaceRoomsProvider>
    </>
  );
}
