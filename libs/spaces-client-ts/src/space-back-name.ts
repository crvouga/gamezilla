export type SpaceBackNameInput = {
  readonly place: string | undefined;
  readonly hasBack: boolean;
  readonly backLabel: string | undefined;
  readonly room: string;
};

export function spaceBackName(input: SpaceBackNameInput): string | undefined {
  if (input.place === undefined || !input.hasBack) return input.backLabel;
  if (input.backLabel !== undefined && input.backLabel !== input.place) {
    return input.room;
  }
  return input.place;
}
