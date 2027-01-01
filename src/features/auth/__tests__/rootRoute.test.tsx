import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import AuthLayout from '@/app/(auth)/_layout';
import WelcomeScreen from '@/app/(auth)/welcome';
import TabsLayout from '@/app/(tabs)/_layout';
import * as nativeIntent from '@/app/+native-intent';
import RootLayout from '@/app/_layout';
import Index from '@/app/index';
import OnboardingScreen from '@/app/onboarding';
import { onboardingKey, tourKey, WELCOME_KEY } from '@/features/onboarding/flags';
import { useOnboarding } from '@/features/onboarding/OnboardingProvider';
import { useFocusLoad } from '@/features/tasks/hooks';
import { copy } from '@/lib/copy';

jest.mock('@/lib/offlineStore', () => ({ onOfflineChange: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

let mockStatus = 'signedOut';
let mockUser: { uid: string } | null = null;
let mockRefresh: () => void = () => {};
jest.mock('@/features/auth/AuthProvider', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot close over imports
  const React = require('react');
  const Context = React.createContext('');
  return {
    AuthProvider: ({ children }: { children: unknown }) => {
      const [, refresh] = React.useReducer((n: number) => n + 1, 0);
      mockRefresh = refresh;
      return React.createElement(Context.Provider, { value: mockStatus }, children);
    },
    useAuth: () => ({ status: React.useContext(Context), user: mockUser, profileError: null }),
  };
});
jest.mock('@/features/projects/ProjectsProvider', () => ({
  ProjectsProvider: ({ children }: { children: unknown }) => children,
}));

jest.mock('@/features/tasks/taskService', () => ({ listUpcoming: jest.fn(async () => []), createTask: jest.fn() }));

jest.mock('@/components/TabBar', () => ({ TabBar: () => null }));

// Loads its data the way the real tabs do.
function LoadingToday() {
  const { status } = useFocusLoad(async () => 'tasks', []);
  return <Text>{`Today ${status}`}</Text>;
}

function ReplaySettings() {
  const { replay } = useOnboarding();
  return <Text onPress={replay}>Replay</Text>;
}

// The real layouts and index, with stub screens behind them.
const routes = {
  _layout: RootLayout,
  '+native-intent': nativeIntent,
  index: Index,
  '(auth)/_layout': AuthLayout,
  '(tabs)/_layout': TabsLayout,
  onboarding: OnboardingScreen,
  'delete-account': () => <Text>Delete screen</Text>,
  '(auth)/welcome': WelcomeScreen,
  '(auth)/sign-in': () => <Text>Sign-in screen</Text>,
  '(tabs)/today': () => <Text>Today screen</Text>,
};

// Expo Router copies expo-linking on first use, so the spy must exist before the first render.
const listen = jest.spyOn(jest.requireMock('expo-linking'), 'addEventListener');

beforeEach(async () => {
  mockUser = null;
  await AsyncStorage.clear();
  await AsyncStorage.setItem(WELCOME_KEY, '1');
});
afterEach(() => jest.restoreAllMocks());

async function setStatus(status: string) {
  mockStatus = status;
  await act(async () => mockRefresh());
}

it.each(['/', 'syncore:///'])('cold launch at %s opens sign-in when signed out', async (initialUrl) => {
  mockStatus = 'signedOut';
  await renderRouter(routes, { initialUrl });
  expect(await screen.findByText('Sign-in screen')).toBeTruthy();
  expect(screen.queryByText(/unmatched/i)).toBeNull();
});

it('cold launch waits for auth, then opens Today when signed in', async () => {
  mockStatus = 'bootstrapping';
  await renderRouter(routes, { initialUrl: 'syncore:///' });
  expect(screen.queryByText('Sign-in screen')).toBeNull();
  await setStatus('signedIn');
  expect(await screen.findByText('Today screen')).toBeTruthy();
});

// AuthProvider goes through 'bootstrapping' on sign-in and straight to 'signedOut' on sign-out.
it.each([[['bootstrapping', 'signedIn']], [['signedIn']]])('follows sign-in (%j) and sign-out', async (steps) => {
  mockStatus = 'signedOut';
  await renderRouter(routes, { initialUrl: '/' });
  await screen.findByText('Sign-in screen');
  for (const step of steps) await setStatus(step);
  expect(await screen.findByText('Today screen')).toBeTruthy();
  await setStatus('signedOut');
  expect(await screen.findByText('Sign-in screen')).toBeTruthy();
});

it('signing out from a pushed screen leaves nothing to go back to', async () => {
  mockStatus = 'signedIn';
  await renderRouter(routes, { initialUrl: '/' });
  await screen.findByText('Today screen');
  await act(async () => router.push('/delete-account'));
  expect(await screen.findByText('Delete screen')).toBeTruthy();
  await setStatus('signedOut');
  expect(await screen.findByText('Sign-in screen')).toBeTruthy();
  expect(router.canGoBack()).toBe(false);
});

// The OAuth callback page opens syncore:// while the app is waiting in the background.
it.each([
  ['syncore://', 'Delete screen'],
  ['syncore:///', 'Delete screen'],
  ['syncore://today', 'Today screen'],
])('returning through %s while running shows %s', async (url, expected) => {
  listen.mockClear();
  mockStatus = 'signedIn';
  await renderRouter(routes, { initialUrl: '/' });
  await screen.findByText('Today screen');
  await act(async () => router.push('/delete-account'));
  await screen.findByText('Delete screen');
  await act(async () => {
    const [, listener] = listen.mock.lastCall as [string, (event: { url: string }) => void];
    listener({ url });
  });
  expect(await screen.findByText(expected)).toBeTruthy();
  expect(screen.queryByText(/unmatched/i)).toBeNull();
});

describe('first open and new accounts', () => {
  it('shows Welcome once, and Skip leads to sign-in', async () => {
    await AsyncStorage.clear();
    mockStatus = 'signedOut';
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByLabelText(copy.welcome.label)).toBeTruthy();
    expect(screen.queryByText('Sign-in screen')).toBeNull();
    await fireEvent.press(screen.getByText(copy.onboarding.skip));
    expect(await screen.findByText('Sign-in screen')).toBeTruthy();
    expect(await AsyncStorage.getItem(WELCOME_KEY)).toBe('1');
  });

  it('opens onboarding for a new account, and Skip leads to Today with the tour waiting', async () => {
    mockStatus = 'signedIn';
    mockUser = { uid: 'new' };
    await AsyncStorage.setItem(onboardingKey('new'), 'pending');
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText(copy.onboarding.hello.titleNoName)).toBeTruthy();
    await fireEvent.press(screen.getByText(copy.onboarding.skip));
    expect(await screen.findByText('Today screen')).toBeTruthy();
    expect(await AsyncStorage.getItem(onboardingKey('new'))).toBe('done');
    expect(await AsyncStorage.getItem(tourKey('new'))).toBe('pending');
  });

  it('opens onboarding after signing up from the sign-in screen', async () => {
    mockStatus = 'signedOut';
    await renderRouter(routes, { initialUrl: '/' });
    await screen.findByText('Sign-in screen');
    await AsyncStorage.setItem(onboardingKey('new'), 'pending');
    mockUser = { uid: 'new' };
    await setStatus('bootstrapping');
    await setStatus('signedIn');
    expect(await screen.findByText(copy.onboarding.hello.titleNoName)).toBeTruthy();
  });

  it('never shows onboarding to an existing account', async () => {
    mockStatus = 'signedIn';
    mockUser = { uid: 'old' };
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Today screen')).toBeTruthy();
    expect(screen.queryByText(copy.onboarding.hello.titleNoName)).toBeNull();
  });

  it('opens the app when storage cannot be read', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('broken'));
    jest.spyOn(AsyncStorage, 'multiGet').mockRejectedValue(new Error('broken'));
    mockStatus = 'signedIn';
    mockUser = { uid: 'new' };
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Today screen')).toBeTruthy();
  });

  it('opens a widget link on top of Today when it starts the app', async () => {
    mockStatus = 'signedIn';
    mockUser = { uid: 'old' };
    await renderRouter(
      { ...routes, 'new-task': () => <Text>New task screen</Text> },
      // renderRouter skips +native-intent, which Android runs on the link first.
      { initialUrl: nativeIntent.redirectSystemPath({ path: 'syncore://new-task', initial: true }) ?? '' },
    );
    expect(await screen.findByText('New task screen')).toBeTruthy();
    expect(router.canGoBack()).toBe(true);
    await act(async () => router.back());
    expect(await screen.findByText('Today screen')).toBeTruthy();
  });

  it('loads Today after the intro is replayed from Settings', async () => {
    mockStatus = 'signedIn';
    mockUser = { uid: 'old' };
    await renderRouter(
      { ...routes, '(tabs)/today': LoadingToday, '(tabs)/settings': ReplaySettings },
      { initialUrl: '/' },
    );
    expect(await screen.findByText('Today ready')).toBeTruthy();
    await act(async () => router.navigate('/settings'));
    await fireEvent.press(await screen.findByText('Replay'));
    await fireEvent.press(await screen.findByText(copy.onboarding.skip));
    expect(await screen.findByText('Today ready')).toBeTruthy();
  });
});
