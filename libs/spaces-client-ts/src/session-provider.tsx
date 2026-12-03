import type { JSX } from '@solidjs/web';

import { EndSpaceModalProvider } from './end-space-modal-provider';
import { LeaveSpaceModalProvider } from './leave-space-modal-provider';
import { MeetHostedSpaces } from './meet-hosted-spaces';
import { ReconcileEndedOpenSessions } from './reconcile-ended-open-sessions';
import { SpaceGameSessionEffects } from './space-game-session-effects';
import { SpacePresenceProbe } from './space-presence-probe';
import { AppSpaceRoomsProvider } from './space-rooms-provider';

export default function SpacesSession(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <>
      <ReconcileEndedOpenSessions />
      <AppSpaceRoomsProvider>
        <MeetHostedSpaces />
        <SpacePresenceProbe />
        <SpaceGameSessionEffects />
        <EndSpaceModalProvider>
          <LeaveSpaceModalProvider>{props.children}</LeaveSpaceModalProvider>
        </EndSpaceModalProvider>
      </AppSpaceRoomsProvider>
    </>
  );
}
