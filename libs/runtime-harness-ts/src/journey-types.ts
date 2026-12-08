import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

export type JourneyDriver = Driver;

export type JourneyAccess = 'anonymous' | 'signed-in';

export type JourneyBrowser = {
  readonly googleAuthorizationOrigin: string;
  readonly oauthCallbackOrigin: string;
  waitForNavigation(
    match: (url: string) => boolean,
    timeoutMs: number
  ): Promise<string>;
};

export type OpeningResult =
  | {
      readonly kind: 'simulated';
      readonly settingsVisible: boolean;
      readonly spinnerShown: boolean;
      readonly settingsAtMs: number;
    }
  | {
      readonly kind: 'browser';
      readonly settingsAtMs: number | null;
      readonly spinnerFrames: number;
      readonly spinnerAtMs: number | null;
      readonly runtimeSettingsVisible: boolean;
      readonly layoutShift: number;
    };

export type ScreenOpening = {
  readonly path: string;
  readonly layoutShift: number;
  readonly moved: readonly string[];
  readonly settled: boolean;
};

export type SimulatedScreenOpening = {
  readonly path: string;
  readonly settled: boolean;
};

export type ScreensOpening =
  | {
      readonly kind: 'simulated';
      readonly screens: readonly SimulatedScreenOpening[];
    }
  | { readonly kind: 'browser'; readonly openings: readonly ScreenOpening[] };

export type JourneyGestures = (ui: Driver) => Promise<void>;

export type JourneyPeerDevice = {
  spaceLink(): Promise<string>;
  reopen(): Promise<void>;
  offline(): Promise<void>;
  online(): Promise<void>;
  anotherSignedInDevice(): Promise<void>;
};

export type JourneyHost = {
  readonly runId: string;
  now(): Promise<number>;
  elapse(milliseconds: number): Promise<void>;
  readonly browser: JourneyBrowser | null;
  readonly showsPuzzleAnswers: boolean;
  open(access: JourneyAccess): Promise<void>;
  openAndChooseSettings(): Promise<OpeningResult>;
  reopenEachScreen(): Promise<ScreensOpening>;
  openPeer(access: JourneyAccess): Promise<void>;
  readonly peerDevice: JourneyPeerDevice;
  act(name: string, gestures: JourneyGestures): Promise<void>;
  actAsGuest(name: string, gestures: JourneyGestures): Promise<void>;
  spaceLink(): Promise<string>;
  openLink(link: string): Promise<void>;
  openGuest(link: string): Promise<void>;
  offline(): Promise<void>;
  online(): Promise<void>;
  reopen(): Promise<void>;
  defer(key: string, cleanup: JourneyGestures): void;
  settle(key: string): void;
};

const SPACE_LINK = /\/space\/[^/?#]+/;

export function spaceLinkFromLocation(location: string): string {
  const link = SPACE_LINK.exec(location)?.[0];
  if (link === undefined) {
    throw new Error(`the app is not on a space link (${location})`);
  }
  return link;
}

export type JourneyWorld = {
  readonly journey: JourneyHost;
  opening?: OpeningResult;
  screens?: ScreensOpening;
};

export function journeyDevice(
  host: JourneyHost,
  actor: string
): JourneyHost['act'] {
  if (actor === 'alice') return host.act;
  if (actor === 'bob') return host.actAsGuest;
  throw new Error(`the two-person journey has no device for ${actor}`);
}
