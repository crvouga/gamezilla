import { AccountScreen } from '@libs/auth-client-ts/account-screen';
import { useOffered } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { JSX } from '@solidjs/web';

export default function AccountRoute(): JSX.Element {
  const offersExport = useOffered(PERMISSION.profileExportData);
  const offersDeletion = useOffered(PERMISSION.profileDeleteAccount);
  return (
    <AccountScreen
      canExportData={offersExport()}
      canDeleteAccount={offersDeletion()}
    />
  );
}
