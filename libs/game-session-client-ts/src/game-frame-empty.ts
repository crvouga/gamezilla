import type { FrameNext, FramePlay, FrameTable } from './game-frame-view-types';

export const FRAME_NO_PLAY: FramePlay = {
  drawOffered: false,
  away: null,
  offerAgainLater: false,
  canOfferDraw: false,
  canAnswerDraw: false,
  canClaimWin: false,
  canResign: false,
  heldOfferDraw: false,
  heldResign: false,
  canCancel: false,
  boardActions: [],
  leadingBoardActions: [],
  sessionActions: [],
};

export const FRAME_NO_TABLE: FrameTable = {
  shape: 'none',
  near: null,
  others: [],
};

export const FRAME_NO_NEXT: FrameNext = {
  plays: false,
  canCreate: false,
  reviewable: false,
};
