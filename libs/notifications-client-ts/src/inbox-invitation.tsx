/** @jsxImportSource @solidjs/web */
import type { JSX } from '@solidjs/web';
import { createContext, useContext } from 'solid-js';

/** Makes the inbox's unlock invitation once for as long as the app stays open. */
export type InboxInvitation = {
  readonly once: (invite: () => void) => void;
};

const InboxInvitationContext = createContext<InboxInvitation | null>(null);

/**
 * Remembers, above the inbox screen, that its guest was already invited to
 * sign in: the tab mounts the screen again on every visit, and the screen
 * still says how to unlock it without a dialog opening over it each time.
 */
export function InboxInvitationProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  let invited = false;
  const invitation: InboxInvitation = {
    once: (invite) => {
      if (invited) return;
      invited = true;
      invite();
    },
  };
  return (
    <InboxInvitationContext value={invitation}>
      {props.children}
    </InboxInvitationContext>
  );
}

/** Outside the provider (a story, a bare screen) every arrival invites. */
export function useInboxInvitation(): InboxInvitation {
  return useContext(InboxInvitationContext) ?? { once: (invite) => invite() };
}
