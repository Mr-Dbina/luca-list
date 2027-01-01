import { render, screen, userEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { copy, fmt } from '@/lib/copy';
import { ThemeProvider } from '@/theme';

import { RecordingsSheet } from '../RecordingsSheet';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../noteStore', () => ({
  keepRecording: jest.fn(async () => 'kept.m4a'),
  recordingUri: (_uid: string, file: string) => `file:///notes/${file}`,
  deleteRecording: jest.fn(),
}));

// A phone on silent. As in Expo's Android code, a mode that leaves out playsInSilentMode turns it off,
// and play() then does nothing and reports no error.
const mockPhone = { playsInSilentMode: true, heard: false };
const mockPlayer = {
  replace: jest.fn(),
  pause: jest.fn(),
  play: () => {
    mockPhone.heard = mockPhone.playsInSilentMode;
  },
};
const mockRecorder = { prepareToRecordAsync: async () => {}, record: () => {}, stop: async () => {}, uri: 'file:///a' };
jest.mock('expo-audio', () => ({
  RecordingPresets: {},
  requestRecordingPermissionsAsync: async () => ({ granted: true }),
  setAudioModeAsync: async (mode: { playsInSilentMode?: boolean }) => {
    mockPhone.playsInSilentMode = mode.playsInSilentMode ?? false;
  },
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0 }),
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => ({ durationMillis: 10_000 }),
}));

const text = copy.notes.audio;
const button = (name: string | RegExp) => screen.getByRole('button', { name });

it('plays a recording right after it was made, with the phone on silent', async () => {
  const user = userEvent.setup();
  const onChange = jest.fn(async () => {});
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <RecordingsSheet
          uid="alice"
          noteId="n1"
          recordings={[{ file: 'first.m4a', seconds: 10 }]}
          onChange={onChange}
          onClose={() => {}}
        />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await user.press(button(text.record));
  await user.press(button(new RegExp(`^${text.stop}`)));
  expect(onChange).toHaveBeenCalledWith([
    { file: 'first.m4a', seconds: 10 },
    { file: 'kept.m4a', seconds: 10 },
  ]);
  await user.press(button(fmt(text.play, { n: 1 })));
  expect(mockPlayer.replace).toHaveBeenCalledWith({ uri: 'file:///notes/first.m4a' });
  expect(mockPhone.heard).toBe(true);
});
