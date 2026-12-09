import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import type { JSX } from '@solidjs/web';
import { removeSpacePersonCopy } from './remove-space-person-step';
import type { SpacePerson } from './space-person-view';
import { useRemoveSpaceUser } from './use-remove-space-user';

/**
 * Removes a person from the space: a confirm, then a dialog of its own for
 * the wait and the outcome. It opens over whatever asked (the space, or the
 * People and Share pages, which stay put underneath).
 */
export function RemoveSpacePersonModal(props: {
  readonly spaceId: string;
  readonly person: SpacePerson;
  readonly onClose: () => void;
  /** False while it fades out for the person it was opened for. */
  readonly visible?: boolean | undefined;
}): JSX.Element {
  const remove = useRemoveSpaceUser();
  return (
    <MutationModal
      visible={props.visible ?? true}
      stackId="remove-space-person"
      {...removeSpacePersonCopy({
        get name() {
          return props.person.name;
        },
        onClose: () => props.onClose(),
        operation: () => remove(props.spaceId, props.person.id),
      })}
    />
  );
}
