import type { JSX } from '@solidjs/web';
import { LeaveSpaceModalProvider } from './leave-space-modal-provider';
import { MeetHostedSpaces } from './meet-hosted-spaces';
import { ReconcileStoppedOpenSessions } from './reconcile-stopped-open-sessions';
import { SpaceGameSessionEffects } from './space-game-session-effects';
import { SpacePresenceProbe } from './space-presence-probe';
import { AppSpaceRoomsProvider } from './space-rooms-provider';
import { StopSpaceModalProvider } from './stop-space-modal-provider';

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
