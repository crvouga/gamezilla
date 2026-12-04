import { present } from '@pkgs/assert-root-shared-ts/present';
export function isSpaceMiniplayerHidden(args: {
  activeSpaceCount: number;
}): boolean {
  return args.activeSpaceCount === 0;
}

export type MiniplayerMode =
  | { readonly mode: 'hidden'; readonly spaceIds: readonly [] }
  | {
      readonly mode: 'single';
      readonly spaceIds: readonly [string];
      readonly primarySpaceId: string;
    }
  | {
      readonly mode: 'stack';
      readonly spaceIds: readonly string[];
      readonly primarySpaceId: string;
    };

export function resolveMiniplayerMode(
  spaceIds: readonly string[]
): MiniplayerMode {
  if (spaceIds.length === 0) {
    return { mode: 'hidden', spaceIds: [] };
  }
  const primarySpaceId = present(spaceIds[0], 'spaceIds[0]');
  if (spaceIds.length === 1) {
    return {
      mode: 'single',
      spaceIds: [primarySpaceId],
      primarySpaceId,
    };
  }
  return {
    mode: 'stack',
    spaceIds,
    primarySpaceId,
  };
}
