import { expect, test } from 'bun:test';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { composeSubClients } from '@libs/sub-client-ts/compose-client';
import { render } from '@solidjs/web';
import { createContext, useContext } from 'solid-js';

test('tab icons and session children mount under all contributed providers', () => {
  const Outer = createContext<string>();
  const Inner = createContext<string>();
  const first = defineSubClient({
    name: 'outer',
    routes: [],
    chrome: (props) => <Outer value="outer">{props.children}</Outer>,
  });
  const second = defineSubClient({
    name: 'inner',
    routes: [],
    session: (props) => (
      <Inner value={useContext(Outer) + '-inner'}>{props.children}</Inner>
    ),
  });
  const { Chrome, Session } = composeSubClients([first, second]);
  const Child = () => <span>{useContext(Inner)}</span>;
  const root = document.createElement('div');
  const dispose = render(
    () => (
      <Chrome>
        <Session>
          <Child />
        </Session>
      </Chrome>
    ),
    root
  );
  try {
    expect(root.textContent).toBe('outer-inner');
  } finally {
    dispose();
  }
});
