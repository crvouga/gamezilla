import { ownPrivacySettings } from './own-privacy-settings-query';
import { ownProfileDetails } from './own-profile-details-query';
import { ownProfile } from './own-profile-query';
import { profilesByIds } from './profiles-by-ids-query';

export const PROFILE_QUERIES = [
  ownProfile,
  profilesByIds,
  ownProfileDetails,
  ownPrivacySettings,
] as const;
