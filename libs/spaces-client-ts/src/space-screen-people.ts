import type { SpacePerson as SpaceShellPerson } from '@pkgs/space-ui-client-ts/space-types';
import { avatarInitials } from '@pkgs/ui-root-client-ts/avatar';

export type SpaceScreenFace = {
  readonly id: string;
  readonly name: string | null;
  readonly svg: string | undefined;
};

export type SpaceScreenPeopleInput = {
  readonly faces: readonly SpaceScreenFace[];
  readonly hostId: string | null;
  readonly myId: string;
  readonly idle: ReadonlySet<string>;
};

export function spaceScreenPeople(
  input: SpaceScreenPeopleInput
): readonly SpaceShellPerson[] {
  const people = input.faces.map((face): SpaceShellPerson => {
    const name = face.name ?? '';
    const initials = avatarInitials(name);
    return {
      id: face.id,
      kind: 'person',
      name,
      you: face.id === input.myId,
      host: face.id === input.hostId,
      status: input.idle.has(face.id) ? 'away' : undefined,
      initials: initials.length > 0 ? initials : undefined,
      tintKey: face.id,
      svg: face.svg,
    };
  });
  return [
    ...people.filter((person) => person.host === true),
    ...people.filter((person) => person.host !== true),
  ];
}
