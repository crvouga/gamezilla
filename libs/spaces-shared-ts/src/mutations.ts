import { addSpaceUserMutation } from './add-space-user-mutation';
import {
  closeEndedOpenSessionsMutation,
  closeStoppedOpenSessionsMutation,
} from './close-stopped-open-sessions-mutation';
import { joinSpaceMutation } from './join-space-mutation';
import { leaveSpaceMutation } from './leave-space-mutation';
import { markSpaceJoinAnnouncedMutation } from './mark-join-announced-mutation';
import { removeSpaceUserMutation } from './remove-space-user-mutation';
import { renameSpaceMutation } from './rename-space-mutation';
import {
  createSpaceMutation,
  startSpaceMutation,
} from './start-space-mutation';
import { endSpaceMutation, stopSpaceMutation } from './stop-space-mutation';

export const SPACE_MUTATIONS = [
  startSpaceMutation,
  createSpaceMutation,
  joinSpaceMutation,
  leaveSpaceMutation,
  stopSpaceMutation,
  endSpaceMutation,
  renameSpaceMutation,
  addSpaceUserMutation,
  removeSpaceUserMutation,
  markSpaceJoinAnnouncedMutation,
  closeStoppedOpenSessionsMutation,
  closeEndedOpenSessionsMutation,
] as const;
