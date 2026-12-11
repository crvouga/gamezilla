import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';

export type LeadFace = {
  readonly size: 'lg' | 'md';
  readonly fullWidth: boolean;
};

/** The one next step's button: across the screen on a phone. */
export function useLeadFace(): () => LeadFace {
  const mode = useLayoutMode();
  return () =>
    mode() === 'compact'
      ? { size: 'lg', fullWidth: true }
      : { size: 'md', fullWidth: false };
}
