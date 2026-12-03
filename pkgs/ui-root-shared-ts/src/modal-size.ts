export type ModalSize = 'small' | 'medium' | 'large' | 'fullWidth';

export const MODAL_WIDTH_PX: Record<Exclude<ModalSize, 'fullWidth'>, number> = {
  small: 360,
  medium: 440,
  large: 720,
};

export const MODAL_CONTENT_MARGIN_STEP = 4;

const MIN_MODAL_WIDTH_PX = 200;

export const SMALL_MODAL_INSET_PX = 20;

function availableWidth(layoutWidth: number, marginPx: number): number {
  const gutter = marginPx * 2;
  return Math.max(0, layoutWidth - gutter);
}

export function resolveModalLayoutWidth(
  size: ModalSize,
  layoutWidth: number,
  marginPx: number,
  inset = false
): number {
  const available = availableWidth(layoutWidth, marginPx);
  if (size === 'fullWidth') {
    return Math.max(MIN_MODAL_WIDTH_PX, available);
  }
  const bucket = MODAL_WIDTH_PX[size];
  const room = inset ? available - SMALL_MODAL_INSET_PX * 2 : available;
  const clamped = Math.min(bucket, room);
  return Math.max(MIN_MODAL_WIDTH_PX, clamped);
}

export function resolveModalLayoutMaxHeight(
  layoutHeight: number,
  marginPx: number
): number {
  const gutter = marginPx * 2;
  return Math.max(MIN_MODAL_WIDTH_PX, layoutHeight - gutter);
}
