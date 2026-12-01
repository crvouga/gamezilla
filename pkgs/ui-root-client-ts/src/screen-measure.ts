export type ScreenMeasure = 'menu' | 'prose' | 'list' | 'full';

export const SCREEN_MAX_WIDTH: Readonly<Record<ScreenMeasure, string>> = {
  prose: '720px',
  menu: '720px',
  list: '720px',
  full: '100%',
};
