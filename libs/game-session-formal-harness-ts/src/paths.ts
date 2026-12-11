import { join } from 'node:path';

export const PACKAGE_DIR = join(import.meta.dirname, '..');
export const FORMAL_DIR = join(PACKAGE_DIR, 'formal');
export const LEAN_DIR = join(FORMAL_DIR, 'lean');
export const LEAN_SOURCE_DIR = join(LEAN_DIR, 'sessionproofs');
export const TLA_DIR = join(FORMAL_DIR, 'tla');
export const TLC_WORK_DIR = join(PACKAGE_DIR, '.cache', 'tlc');
