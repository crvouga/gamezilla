import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { iosLobbyCountsKey } from '../src/ios-lobby-copy';
import { bindIosLobbyTap, paintIosLobbyFirst } from '../src/ios-lobby-paint';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  globalThis.__iosLobbyCounts = undefined;
  globalThis.__iosLobbyPost = undefined;
  globalThis.__iosLobbyTapped = undefined;
});

function emptySpacesSnapshot(): string {
  const db = new Database(':memory:');
  db.run('CREATE TABLE spaces (id TEXT, ended_at TEXT, deleted_at TEXT)');
  const saved = Buffer.from(db.serialize()).toString('base64');
  db.close();
  return saved;
}

test('an empty snapshot is remembered for the next launch', () => {
  const posted: string[] = [];
  globalThis.__iosLobbyPost = (body) => {
    posted.push(body);
  };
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
  expect(posted).toEqual(['{"hosted":0,"live":0}', '{"hosted":0,"live":0}']);
});

test('a tap on the early lobby still reaches the handler', () => {
  globalThis.__iosLobbyTapped = true;
  let ran = false;
  expect(
    bindIosLobbyTap(() => {
      ran = true;
    })
  ).toBe(true);
  expect(ran).toBe(true);
  expect(globalThis.__iosLobbyTapped).toBe(false);
});

test('the lobby waits until the native count is stored', async () => {
  const gate: { run: (() => void) | null } = { run: null };
  globalThis.__iosLobbyPost = () =>
    new Promise((resolve) => {
      gate.run = () => {
        resolve(true);
      };
    });
  localStorage.setItem('sqlite-snapshot:main', emptySpacesSnapshot());
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  const painted = paintIosLobbyFirst(document);
  expect(root.querySelector('button')).toBeNull();
  const run = gate.run;
  if (run === null) throw new Error('missing release');
  run();
  expect(await painted).toBe(true);
  expect(root.querySelector('p')?.textContent).toBe('No spaces yet');
});

test('an injected count does not read local storage', () => {
  const posted: string[] = [];
  globalThis.__iosLobbyPost = (body) => {
    posted.push(body);
  };
  const saved = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('localStorage');
    },
  });
  try {
    globalThis.__iosLobbyCounts = '{"hosted":1,"live":0}';
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    expect(paintIosLobbyFirst(document)).toBe(true);
    expect(root.querySelector('p')?.textContent).toBe('Hosting 1 space');
    expect(posted).toEqual(['{"hosted":1,"live":0}']);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: saved,
    });
  }
});

test('an injected count skips the snapshot', () => {
  localStorage.setItem('sqlite-snapshot:main', 'not-a-database');
  globalThis.__iosLobbyCounts = '{"hosted":0,"live":0}';
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  expect(paintIosLobbyFirst(document)).toBe(true);
  expect(root.querySelector('p')?.textContent).toBe('No spaces yet');
});
