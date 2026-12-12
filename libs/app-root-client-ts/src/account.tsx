import { AccountScreen } from '@libs/auth-client-ts/account-screen';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { JSX } from '@solidjs/web';

export default function AccountRoute(): JSX.Element {
  const canExportData = useCan(PERMISSION.profileExportData);
  const canDeleteAccount = useCan(PERMISSION.profileDeleteAccount);
  return (
    <AccountScreen
      canExportData={canExportData()}
      canDeleteAccount={canDeleteAccount()}
    />
  );
}
