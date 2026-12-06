import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { iosLobbyCountsKey } from '../src/ios-lobby-copy';
import { paintIosLobbyFirst } from '../src/ios-lobby-paint';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

function emptySpacesSnapshot(): string {
  const db = new Database(':memory:');
  db.run('CREATE TABLE spaces (id TEXT, ended_at TEXT, deleted_at TEXT)');
  const saved = Buffer.from(db.serialize()).toString('base64');
  db.close();
  return saved;
}

test('an empty snapshot is remembered for the next launch', () => {
  localStorage.setItem('sqlite-snapshot:main', emptySpacesSnapshot());
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  expect(paintIosLobbyFirst(document)).toBe(true);
  localStorage.removeItem('sqlite-snapshot:main');
  root.replaceChildren();
  expect(paintIosLobbyFirst(document)).toBe(true);
  expect(root.querySelector('p')?.textContent).toBe('No spaces yet');
  expect(localStorage.getItem(iosLobbyCountsKey())).toBe(
    '{"hosted":0,"live":0}'
  );
});
