import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import type { HarnessClockBundle } from '@pkgs/clock-shared-ts/harness-clock';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ModalBackdrop } from '@pkgs/ui-root-client-ts/modal-backdrop';
import { ModalContent } from '@pkgs/ui-root-client-ts/modal-content';
import {
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from '@pkgs/ui-root-client-ts/modal-parts';
import { ModalRoot } from '@pkgs/ui-root-client-ts/modal-root';
import { RangeControl } from '@pkgs/ui-root-client-ts/range-control';
import { ScreenBase } from '@pkgs/ui-root-client-ts/screen-base';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';

const COMPACT = { width: 390, height: 844 };

export function DemoProviders(props: {
  harness: HarnessClockBundle;
  children: JSX.Element;
}): JSX.Element {
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  return (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={props.harness.clock} timers={props.harness.timers}>
        <ThemeProvider fixedLayout={COMPACT}>
          <SurfaceStackProvider>{props.children}</SurfaceStackProvider>
        </ThemeProvider>
      </ClockProvider>
    </I18nProvider>
  );
}

function HelpDialog(props: {
  open: boolean;
  onClose: () => void;
}): JSX.Element {
  return (
    <ModalRoot
      visible={props.open}
      onRequestClose={props.onClose}
      dataSet={{ testid: 'help-dialog' }}
    >
      <ModalBackdrop onClick={props.onClose}>
        <ModalContent>
          <ModalHeader title="Help" />
          <ModalBody message="Use your email to sign in." />
          <ModalFooter>
            <ModalButton
              label="Got it"
              onClick={props.onClose}
              dataSet={{ testid: 'help-close' }}
            />
          </ModalFooter>
        </ModalContent>
      </ModalBackdrop>
    </ModalRoot>
  );
}

function ScopedCounter(props: { id: string }): JSX.Element {
  const [count, setCount] = createSignal(0);
  return (
    <div data-testid={props.id}>
      <span data-testid="counter-value">{count()}</span>
      <Button
        title="Increment this counter"
        onClick={() => setCount((value) => value + 1)}
        dataSet={{ testid: 'counter-increment' }}
      />
    </div>
  );
}

function createLoginState(onLogin: (email: string) => void) {
  const [email, setEmail] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [count, setCount] = createSignal(0);
  const [position, setPosition] = createSignal(500);
  const [help, setHelp] = createSignal(false);
  const submit = (): void => {
    if (email().length > 0 && password().length > 0) onLogin(email());
  };
  return {
    email,
    setEmail,
    password,
    setPassword,
    count,
    setCount,
    position,
    setPosition,
    help,
    setHelp,
    submit,
  };
}

type LoginState = ReturnType<typeof createLoginState>;

function LoginFields(props: { state: LoginState }): JSX.Element {
  return (
    <div class="box gap-3" data-testid="login-form">
      <TextInput
        label="Email"
        value={props.state.email()}
        onChangeText={props.state.setEmail}
        onSubmitEditing={props.state.submit}
        dataSet={{ testid: 'email' }}
      />
      <TextInput
        label="Password"
        value={props.state.password()}
        onChangeText={props.state.setPassword}
        secureTextEntry
        dataSet={{ testid: 'password' }}
      />
      <Button
        title="Submit"
        onClick={props.state.submit}
        dataSet={{ testid: 'submit' }}
      />
      <RangeControl
        label="Position"
        min={0}
        max={1000}
        value={props.state.position()}
        onInput={props.state.setPosition}
        dataSet={{ testid: 'position' }}
      />
      <p data-testid="position-value">{props.state.position()}</p>
      <p class="text" data-testid="count">
        {String(props.state.count())}
      </p>
      <Button
        title="Increment"
        onClick={() => props.state.setCount((c) => c + 1)}
        dataSet={{ testid: 'inc' }}
      />
      <Button
        title="Help"
        onClick={() => props.state.setHelp(true)}
        dataSet={{ testid: 'open-help' }}
      />
      <div class="box" data-testid="hidden-note" hidden>
        <p class="text">{'never shown'}</p>
      </div>
      <HelpDialog
        open={props.state.help()}
        onClose={() => props.state.setHelp(false)}
      />
      <ScopedCounter id="counter-one" />
      <ScopedCounter id="counter-two" />
    </div>
  );
}

function LoginScreen(props: { onLogin: (email: string) => void }): JSX.Element {
  const state = createLoginState((email) => props.onLogin(email));
  return (
    <ScreenBase
      screenId="login"
      breadcrumbs={[{ name: 'Sign in' }]}
      scroll
      content={() => <LoginFields state={state} />}
    />
  );
}

function HomeScreen(props: {
  email: string;
  onLogout: () => void;
}): JSX.Element {
  return (
    <ScreenBase
      screenId="home"
      breadcrumbs={[{ name: 'Home' }]}
      content={() => (
        <div class="box" data-testid="home">
          <p class="text" data-testid="welcome">{`Welcome ${props.email}`}</p>
          <Button
            title="Log out"
            onClick={props.onLogout}
            dataSet={{ testid: 'logout' }}
          />
        </div>
      )}
    />
  );
}

export function DemoApp(props: { harness: HarnessClockBundle }): JSX.Element {
  const [user, setUser] = createSignal<string | null>(null);
  return (
    <DemoProviders harness={props.harness}>
      <Show
        when={user()}
        fallback={<LoginScreen onLogin={(email) => setUser(email)} />}
      >
        {(email) => (
          <HomeScreen email={email()} onLogout={() => setUser(null)} />
        )}
      </Show>
    </DemoProviders>
  );
}

export function createDemoClock(): HarnessClockBundle & {
  pump: () => Promise<void>;
} {
  const harness = createHarnessClock();
  return {
    ...harness,
    pump: async () => {
      harness.clock.advance(1);
      await Promise.resolve();
    },
  };
}
