import type { JSX } from '@solidjs/web';

import { GlobalMenuIdentityLiveBridge } from './global-menu-identity-bridge';
import { ProfileProvider } from './profile-provider';

export default function ProfileSession(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <ProfileProvider>
      <GlobalMenuIdentityLiveBridge>
        {props.children}
      </GlobalMenuIdentityLiveBridge>
    </ProfileProvider>
  );
}
