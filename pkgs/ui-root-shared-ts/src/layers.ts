import { readGroup, readNumber } from './design-tokens';
import designTokens from './design-tokens.json' with { type: 'json' };

const { layer: layerTokens } = designTokens;

export const layer = readGroup({}, layerTokens, readNumber);
