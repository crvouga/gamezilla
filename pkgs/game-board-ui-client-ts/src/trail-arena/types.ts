export type TrailHeading = 'up' | 'right' | 'down' | 'left';

export type TrailRiderIndex = 0 | 1 | 2 | 3;

export type TrailSlot = 0 | 1;

export type TrailRider = {
  readonly index: TrailRiderIndex;
  readonly x: number;
  readonly y: number;
  readonly heading: TrailHeading;
  readonly next?: TrailHeading | undefined;
  readonly alive: boolean;
  readonly mark: string;
  readonly controlSlot: TrailSlot | null;
  readonly label: string;
};

export type TrailCrash = {
  readonly index: TrailRiderIndex;
  readonly x: number;
  readonly y: number;
};

export type TrailOverlay = {
  readonly title: string;
  readonly detail?: string | undefined;
};

export type TrailControls = {
  readonly riders: readonly TrailRider[];
  readonly enabled: boolean;
  readonly onDirection: (heading: TrailHeading, rider: TrailSlot) => void;
};

export type TrailArenaProps = TrailControls & {
  /** Round identity lets the follow camera cut directly to the next start. */
  readonly round?: number | undefined;
  /** A spectator can inspect the live arena without taking a rider. */
  readonly inspectable?: boolean | undefined;
  /** Left and right touch ownership, in spatial order. Labels sit outside the trails. */
  readonly touchRegions?: readonly [string, string] | undefined;
  /** Columns of cells. */
  readonly width: number;
  /** Rows of cells. */
  readonly height: number;
  /**
   * Row-major, `width * height` characters: `.` is empty, `0`–`3` is a
   * trail cell owned by that rider index.
   */
  readonly cells: string;
  readonly barriers?:
    | readonly {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
      }[]
    | undefined;
  readonly gates?:
    | { readonly column: number; readonly row: number; readonly length: number }
    | undefined;
  readonly crashes: readonly TrailCrash[];
  readonly overlay?: TrailOverlay | undefined;
  /** The game is away (reconnecting): the drawing dims, so it never looks live. */
  readonly dimmed?: boolean | undefined;
  readonly label: string;
  readonly instructionsId: string;
  readonly testId: string;
  /**
   * `regular` (default): each head two cells across. `large`: 1.4 times
   * that, for a phone's small cells, so a head and its letter read at a
   * glance.
   */
  readonly heads?: 'regular' | 'large' | undefined;
  readonly camera?: 'follow' | 'arena' | undefined;
};

export const TRAIL_RIDER_INDICES: readonly TrailRiderIndex[] = [0, 1, 2, 3];
