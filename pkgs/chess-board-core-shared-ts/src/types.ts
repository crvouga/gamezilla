export type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type Piece = {
  color: PieceColor;
  type: PieceType;
};

export type PieceCode =
  | 'wp'
  | 'wn'
  | 'wb'
  | 'wr'
  | 'wq'
  | 'wk'
  | 'bp'
  | 'bn'
  | 'bb'
  | 'br'
  | 'bq'
  | 'bk';

export type BoardOrientation = 'white' | 'black';

export type Move = {
  from: Square;
  to: Square;
  promotion?: Exclude<PieceType, 'p' | 'k'>;
  san?: string;
  captured?: PieceType;
  castle?: { rookFrom: Square; rookTo: Square };
  enPassant?: true;
};

export type CellFeedbackKind =
  | 'check'
  | 'cross'
  | 'exclamation'
  | 'doubleExclam'
  | 'question'
  | 'questionExclam'
  | 'dot';

export type CellFeedbackCorner =
  | 'topRight'
  | 'topLeft'
  | 'bottomLeft'
  | 'bottomRight'
  | 'center';

export type CellFeedback = {
  kind: CellFeedbackKind;
  shape?: 'badge' | 'outline';
  label?: string;
  color?: string;
  opacity?: number;
  corner?: CellFeedbackCorner;
};

export type BoardArrow = {
  from: Square;
  to: Square;
  color?: string;
  thickness?: number;
  opacity?: number;
  dashed?: boolean;
  knight?: boolean;
  id?: string;
};

export type CellHighlight = {
  color: string;
  opacity?: number;
  ring?: boolean;
};

export type BoardArrowPalette = {
  primary: string;
  secondary: string;
  alt: string;
  danger: string;
  muted: string;
};

export type BoardPromotionPalette = {
  backdrop: string;
  surface: string;
  surfaceActive: string;
  cancel: string;
  ink: string;
};

export type BoardTheme = {
  lightSquare: string;
  darkSquare: string;
  border: string;
  lastMove: string;
  selected: string;
  premove: string;
  hover: string;
  legalMoveDot: string;
  legalMoveCaptureRing: string;
  check: string;
  feedback: Record<CellFeedbackKind, string>;
  arrows: BoardArrowPalette;
  promotion: BoardPromotionPalette;
};

export type Position = readonly (Piece | null)[];
