import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type { Component } from 'solid-js';
import { useContentGame } from './game-context';

export function usePuzzleLibraryNavigation(): () => void {
  const game = useContentGame();
  return () => game.open({ kind: 'library' });
}

export type PuzzlePlayContext = {
  readonly kind: 'pack' | 'playtest' | 'single';
  readonly shellOffersWayOn: boolean;
};

export type PuzzlePlayerProps = {
  readonly definition: string;
  readonly state: string;
  readonly disabled: boolean;
  readonly onAction: (action: string) => void;
  readonly pathPreview?:
    | {
        readonly action: string | null;
        readonly show: (action: (() => string) | null) => void;
      }
    | undefined;
  /** Where the attempt is played; read-only, and games may ignore it. */
  readonly context?: PuzzlePlayContext | undefined;
};

export type PuzzleEditorProps = {
  readonly definition: string;
  readonly disabled: boolean;
  readonly onChange: (definition: string) => void;
  /**
   * Opens the draft's kept copies, so an editor that cannot read the
   * draft can offer the way to an earlier copy right where it says so.
   */
  readonly onChooseCopy?: (() => void) | undefined;
};

export type PuzzlePreviewProps = { readonly definition: string };

export type PuzzleContentFrame = {
  readonly stats: Readonly<Record<string, () => string>>;
  readonly figuresPlacement?: 'panel' | 'board' | undefined;
  readonly turnStatus: (definition: string, state: string) => string | null;
  readonly controls?: Component<PuzzlePlayerProps>;
};

export type PuzzleContentClient = {
  readonly cues: GameCues;
  readonly livePathPreview?: true;
  readonly Player: Component<PuzzlePlayerProps>;
  readonly Support?: Component<PuzzlePlayerProps>;
  readonly frame: PuzzleContentFrame;
  readonly authoring?: {
    readonly initialDefinition: () => string;
    readonly Editor: Component<PuzzleEditorProps>;
    readonly readable?: ((definition: string) => boolean) | undefined;
  };
  readonly Preview?: Component<PuzzlePreviewProps>;
};
