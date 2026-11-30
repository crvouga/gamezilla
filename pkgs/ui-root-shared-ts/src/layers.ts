import { readGroup, readNumber } from './design-tokens';
import { layer as layerTokens } from './design-tokens.json';

export const layer = readGroup({}, layerTokens, readNumber);
