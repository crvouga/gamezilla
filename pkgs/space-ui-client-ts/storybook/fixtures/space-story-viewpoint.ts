import type { SpaceViewerCan } from '../../src/space-types';

export type SpaceStorySeat = 'host' | 'guest';

export const SPACE_STORY_VIEWPOINTS = [
  'host',
  'hostControl',
  'hostMirror',
  'hostOffline',
  'guest',
  'guestMirror',
  'guestHostOffline',
] as const;

export type SpaceStoryViewpointId = (typeof SPACE_STORY_VIEWPOINTS)[number];

export const SPACE_STORY_VIEWPOINT_GLOBAL = 'spaceViewpoint';

export type SpaceStoryViewpoint = {
  readonly id: SpaceStoryViewpointId;
  readonly title: string;
  readonly seat: SpaceStorySeat;
  readonly can: SpaceViewerCan;
  readonly runsRoom: boolean;
  readonly following: boolean;
  readonly online: boolean;
  readonly hostOffline: boolean;
  readonly multipleDevices: boolean;
  readonly readOnly: boolean;
  readonly paused: boolean;
};

export type SpaceStoryViewpointShape = Pick<
  SpaceStoryViewpoint,
  'title' | 'seat' | 'following' | 'online' | 'hostOffline' | 'multipleDevices'
>;

const SHAPES: Readonly<
  Record<SpaceStoryViewpointId, SpaceStoryViewpointShape>
> = {
  host: {
    title: 'Host · one device',
    seat: 'host',
    following: false,
    online: true,
    hostOffline: false,
    multipleDevices: false,
  },
  hostControl: {
    title: 'Host · in control (2 devices)',
    seat: 'host',
    following: false,
    online: true,
    hostOffline: false,
    multipleDevices: true,
  },
  hostMirror: {
    title: 'Host · other device, following',
    seat: 'host',
    following: true,
    online: true,
    hostOffline: false,
    multipleDevices: true,
  },
  hostOffline: {
    title: 'Host · offline (solo)',
    seat: 'host',
    following: false,
    online: false,
    hostOffline: false,
    multipleDevices: false,
  },
  guest: {
    title: 'Guest',
    seat: 'guest',
    following: false,
    online: true,
    hostOffline: false,
    multipleDevices: false,
  },
  guestMirror: {
    title: 'Guest · second device, following',
    seat: 'guest',
    following: true,
    online: true,
    hostOffline: false,
    multipleDevices: true,
  },
  guestHostOffline: {
    title: 'Guest · host offline',
    seat: 'guest',
    following: false,
    online: true,
    hostOffline: true,
    multipleDevices: false,
  },
};

export function spaceStoryCan(seat: SpaceStorySeat): SpaceViewerCan {
  const leads = seat === 'host';
  return { chooseGame: leads, setUpGame: leads, managePeople: leads };
}

export function spaceStoryViewpoint(
  id: SpaceStoryViewpointId
): SpaceStoryViewpoint {
  return spaceStoryViewpointWith(id, {});
}

export function spaceStoryViewpointWith(
  id: SpaceStoryViewpointId,
  overrides: Partial<SpaceStoryViewpointShape>
): SpaceStoryViewpoint {
  const shape = { ...SHAPES[id], ...overrides };
  const runsRoom = shape.seat === 'host';
  const readOnly =
    shape.following || shape.hostOffline || (!runsRoom && !shape.online);
  return {
    ...shape,
    id,
    can: spaceStoryCan(shape.seat),
    runsRoom,
    readOnly,
    paused: readOnly && (shape.hostOffline || !shape.online),
  };
}

export function spaceStoryViewpointId(value: unknown): SpaceStoryViewpointId {
  return SPACE_STORY_VIEWPOINTS.find((id) => id === value) ?? 'host';
}

export function spaceStoryViewpointOf(
  globals: Readonly<Record<string, unknown>>
): SpaceStoryViewpoint {
  return spaceStoryViewpoint(
    spaceStoryViewpointId(globals[SPACE_STORY_VIEWPOINT_GLOBAL])
  );
}

export const SPACE_STORY_VIEWPOINT_TOOLBAR = {
  description: 'Who is looking at the space, and on which device',
  toolbar: {
    icon: 'user' as const,
    dynamicTitle: true,
    items: SPACE_STORY_VIEWPOINTS.map((value) => ({
      value,
      title: SHAPES[value].title,
    })),
  },
};
