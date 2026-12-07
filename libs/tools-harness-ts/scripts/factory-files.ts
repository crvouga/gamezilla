// @io-wall-ok filesystem
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { checked } from './checked-shape';
import {
  type FactoryInstructions,
  isFactoryInstructions,
  type TextFiles,
} from './factory-context';

export const nodeFiles: TextFiles = {
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined),
  write: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
};

export function readText(path: string): string {
  return readFileSync(path, 'utf8');
}

export function loadInstructions(path: string): FactoryInstructions {
  return checked(isFactoryInstructions, JSON.parse(readText(path)), path);
}
