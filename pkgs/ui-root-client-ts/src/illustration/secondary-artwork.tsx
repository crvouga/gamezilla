import type { JSX } from '@solidjs/web';
import barChartImage from '../../assets/fluent-emoji/bar-chart.webp?inline';
import booksImage from '../../assets/fluent-emoji/books.webp?inline';
import crossedSwordsImage from '../../assets/fluent-emoji/crossed-swords.webp?inline';
import handshakeImage from '../../assets/fluent-emoji/handshake.webp?inline';
import mantelpieceClockImage from '../../assets/fluent-emoji/mantelpiece-clock.webp?inline';
import puzzlePieceImage from '../../assets/fluent-emoji/puzzle-piece.webp?inline';
import sportsMedalImage from '../../assets/fluent-emoji/sports-medal.webp?inline';
import trophyImage from '../../assets/fluent-emoji/trophy.webp?inline';
import type { IconProps } from '../create-icon/index';
import { illustration } from './artwork';

export const VictoryArt = /* @__PURE__ */ illustration(trophyImage);
const Handshake = /* @__PURE__ */ illustration(handshakeImage);

/** The decorative Handshake illustration for friends and human opponents. */
export function FriendsArt(
  props: Pick<IconProps, 'size' | 'dataSet'>
): JSX.Element {
  return <Handshake {...props} />;
}
export const TournamentsArt = /* @__PURE__ */ illustration(sportsMedalImage);
export const HistoryArt = /* @__PURE__ */ illustration(mantelpieceClockImage);
export const BooksArt = /* @__PURE__ */ illustration(booksImage);
export const StatsArt = /* @__PURE__ */ illustration(barChartImage);
export const PuzzleArt = /* @__PURE__ */ illustration(puzzlePieceImage);
export const MatchmakingArt = /* @__PURE__ */ illustration(crossedSwordsImage);
