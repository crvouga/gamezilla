export type SurfaceRoleName =
  | 'base'
  | 'raised'
  | 'recessed'
  | 'interactive'
  | 'pressed'
  | 'floating'
  | 'piece';

export type SurfaceRole = {
  readonly summary: string;
  readonly finishes: readonly string[];
  readonly elevations: readonly string[];
};

export const SURFACE_ROLES: Readonly<Record<SurfaceRoleName, SurfaceRole>> = {
  base: {
    summary: 'The table every other surface rests on. It casts nothing.',
    finishes: ['canvas'],
    elevations: [],
  },
  raised: {
    summary:
      'Panels, cards and bars standing proud of the table, lit along the crown.',
    finishes: ['surface', 'bar-accent'],
    elevations: ['card', 'bar'],
  },
  recessed: {
    summary:
      'Fields, tracks, counters and sockets pressed into the plastic; shadow pools under the upper lip.',
    finishes: ['slot'],
    elevations: ['inset'],
  },
  interactive: {
    summary:
      'A molded key resting on its lip. It lifts a hair under a precise pointer.',
    finishes: [
      'raised',
      'action-primary',
      'action-amber',
      'action-danger',
      'action-success',
    ],
    elevations: ['button'],
  },
  pressed: {
    summary:
      'A key pushed onto its lip, or a choice that stays down while it is chosen.',
    finishes: [
      'raised',
      'action-primary',
      'action-amber',
      'action-danger',
      'action-success',
      'slot',
    ],
    elevations: ['button-pressed'],
  },
  floating: {
    summary:
      'Sheets, menus and toasts lifted above the table on a deep cast shadow.',
    finishes: ['raised', 'bar-accent', 'surface'],
    elevations: ['overlay', 'bar'],
  },
  piece: {
    summary:
      'A movable counter, knob, avatar, solid tag or board frame that catches light on its crown and casts onto what it rests on.',
    finishes: [
      'piece',
      'avatar',
      'gloss',
      'raised',
      'action-primary',
      'action-amber',
      'action-danger',
      'action-success',
    ],
    elevations: ['piece', 'card'],
  },
};

export const BOARD_MATERIAL_FINISHES: readonly string[] = [
  'pong-court',
  'hearts-felt',
  'hearts-rail',
  'hearts-paper',
  'quoridor-timber',
  'quoridor-sand',
  'connect-four-rack',
  'connect-four-hole',
  'connect-four-disc',
  'sokoban-floor',
  'battleship-water',
];

export const FREE_ELEVATIONS: readonly string[] = ['bevel'];

export function pairingAllowed(
  finish: string,
  elevations: readonly string[]
): boolean {
  if (BOARD_MATERIAL_FINISHES.includes(finish)) return true;
  return elevations.some(
    (elevation) =>
      FREE_ELEVATIONS.includes(elevation) ||
      Object.values(SURFACE_ROLES).some(
        (role) =>
          role.finishes.includes(finish) && role.elevations.includes(elevation)
      )
  );
}
