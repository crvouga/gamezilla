export const SCREEN_TITLE_REVEAL_OFFSET = 40;

export function shouldShowTopBarTitle(scrollY: number): boolean {
  return scrollY >= SCREEN_TITLE_REVEAL_OFFSET;
}
