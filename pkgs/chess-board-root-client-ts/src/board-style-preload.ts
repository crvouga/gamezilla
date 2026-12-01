// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileCssModule } from '@pkgs/bun-test-solid-client-ts/css-module';

const stylesheet = document.createElement('style');
const path = fileURLToPath(
  new URL('./chess-board/chess-board.module.css', import.meta.url)
);
stylesheet.textContent = compileCssModule(path, readFileSync(path, 'utf8')).css;
document.head.append(stylesheet);
