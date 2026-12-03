import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  children,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  Show,
  useContext,
} from 'solid-js';

type SpaceShellClaims = {
  readonly claim: () => () => void;
};

const SpaceShellClaimContext = createContext<SpaceShellClaims | null>(null);

export function useClaimSpaceShell(): void {
  const claims = useContext(SpaceShellClaimContext);
  if (claims === null) return;
  onCleanup(claims.claim());
}

export function ClaimSpaceShell(): null {
  useClaimSpaceShell();
  return null;
}

export type SpaceShellSlot = () => JSX.Element;

export type SpaceShellClaimFrameProps = {
  /**
   * The default shell around unclaimed content. It receives the content as a
   * slot to render, never as an element it could read itself: a shell that
   * read the content would be rebuilt whenever the content changed.
   */
  readonly shell: (Content: SpaceShellSlot) => JSX.Element;
  readonly children: JSX.Element;
};

function createClaims(): SpaceShellClaims & { claimed: Accessor<boolean> } {
  let count = 0;
  const [changes, setChanges] = createSignal(0, { ownedWrite: true });
  const change = (difference: number): void => {
    count += difference;
    setChanges((n) => n + 1);
  };
  return {
    claimed: () => {
      changes();
      return count > 0;
    },
    claim: () => {
      change(1);
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        change(-1);
      };
    },
  };
}

/**
 * Renders `children` inside `shell` unless a descendant claimed the shell,
 * then bare. The children are created once, before the first branch is
 * chosen (so a claim made in their setup is already counted), and the same
 * nodes move between the branches when the claim flips: nothing below
 * remounts. The shell renders the content through its slot, so a change to
 * the content (a loading stage becoming the screen) never rebuilds the shell
 * around it.
 */
export function SpaceShellClaimFrame(
  props: SpaceShellClaimFrameProps
): JSX.Element {
  const claims = createClaims();
  const content = children(() => (
    <SpaceShellClaimContext value={claims}>
      {props.children}
    </SpaceShellClaimContext>
  ));
  const Content: SpaceShellSlot = () => <>{content()}</>;
  const bare = createMemo(() => {
    content();
    return claims.claimed();
  });
  return (
    <Show when={bare()} fallback={props.shell(Content)}>
      {content()}
    </Show>
  );
}
