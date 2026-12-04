import {
  createActivityPostMutation,
  deleteActivityPostMutation,
  toggleActivityReactionMutation,
} from './activity-mutations';
import { applyEnsuredUsernameMutation } from './apply-ensured-username-mutation';
import { claimUsernameMutation } from './claim-username-mutation';
import { ensureProfileMutation } from './ensure-profile-mutation';
import { patchAvatarMutation } from './patch-avatar-mutation';
import { updatePrivacySettingsMutation } from './update-privacy-settings-mutation';
import { updateProfileDetailsMutation } from './update-profile-details-mutation';

export const PROFILE_MUTATIONS = [
  ensureProfileMutation,
  applyEnsuredUsernameMutation,
  claimUsernameMutation,
  patchAvatarMutation,
  updateProfileDetailsMutation,
  updatePrivacySettingsMutation,
  createActivityPostMutation,
  deleteActivityPostMutation,
  toggleActivityReactionMutation,
] as const;
