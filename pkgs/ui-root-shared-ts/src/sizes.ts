import { readGroup, readPx } from './design-tokens';
import { size } from './design-tokens.json';

export const iconSize = readGroup({}, size.icon, readPx);

export const controlSize = readGroup({}, size.control, readPx);

export const maxWidth = readGroup({}, size.maxWidth, readPx);

export const toggleSize = readGroup({}, size.toggle, readPx);

export const barSize = readGroup({}, size.bar, readPx);

export const ringSize = readGroup({}, size.ring, readPx);
