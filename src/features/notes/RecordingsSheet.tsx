import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/overlays';
import { AppButton, AppText, IconButton } from '@/components/ui';
import { copy, fmt } from '@/lib/copy';
import { spacing, useTheme } from '@/theme';

import { deleteRecording, keepRecording, recordingUri, type Recording } from './noteStore';

const text = copy.notes.audio;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// CMP-32
export function RecordingsSheet({
  uid,
  noteId,
  recordings,
  onChange,
  onClose,
}: {
  uid: string;
  noteId: string;
  recordings: Recording[];
  // Resolves once the note itself is saved.
  onChange: (next: Recording[]) => Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const live = useAudioRecorderState(recorder);
  const player = useAudioPlayer(null);
  const playing = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Recording | null>(null);
  const [error, setError] = useState<string | null>(null);

  const attempt = async (message: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    attempt(text.failed, async () => {
      if (!(await requestRecordingPermissionsAsync()).granted) {
        setError(text.denied);
        return;
      }
      player.pause();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    });

  const stop = () =>
    attempt(text.failed, async () => {
      const seconds = Math.round(live.durationMillis / 1000);
      setRecording(false);
      await recorder.stop();
      // On Android a mode without playsInSilentMode turns it off, and a phone on silent then plays nothing.
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (!recorder.uri) throw new Error('no recording');
      const file = await keepRecording(uid, noteId, recorder.uri);
      await onChange([...recordings, { file, seconds }]);
    });

  const play = (file: string) =>
    attempt(text.playFailed, async () => {
      if (current === file && playing.playing) {
        player.pause();
        return;
      }
      if (current !== file) player.replace({ uri: recordingUri(uid, file) });
      else if (playing.didJustFinish || playing.currentTime >= playing.duration) await player.seekTo(0);
      setCurrent(file);
      player.play();
    });

  const remove = (target: Recording) =>
    attempt(text.failed, async () => {
      if (current === target.file) player.pause();
      setRemoving(null);
      await onChange(recordings.filter((item) => item.file !== target.file));
      deleteRecording(uid, target.file);
    });

  const close = () => void (recording ? stop() : Promise.resolve()).then(onClose);

  return (
    <BottomSheet visible onDismiss={close} title={text.title}>
      {recordings.length === 0 && !recording ? (
        <AppText variant="body" muted>
          {text.empty}
        </AppText>
      ) : null}
      {recordings.map((item, index) => {
        const active = current === item.file && playing.playing;
        const n = index + 1;
        return (
          <View key={item.file} style={styles.row}>
            <IconButton
              icon={active ? 'pause' : 'play'}
              label={fmt(active ? text.pause : text.play, { n })}
              disabled={recording || busy}
              onPress={() => void play(item.file)}
            />
            <View style={styles.flex}>
              <AppText variant="body">{fmt(text.name, { n })}</AppText>
              <AppText variant="caption" muted>
                {active ? `${clock(playing.currentTime)} / ${clock(item.seconds)}` : clock(item.seconds)}
              </AppText>
            </View>
            <IconButton
              icon="trash-outline"
              label={fmt(text.remove, { n })}
              disabled={recording || busy}
              onPress={() => setRemoving(item)}
            />
          </View>
        );
      })}
      {removing ? (
        <View style={styles.confirm}>
          <AppText variant="h3">{text.removeTitle}</AppText>
          <AppText variant="bodySmall" muted>
            {text.removeBody}
          </AppText>
          <View style={styles.row}>
            <AppButton
              label={copy.action.cancel}
              variant="secondary"
              onPress={() => setRemoving(null)}
              style={styles.flex}
            />
            <AppButton
              label={copy.action.delete}
              variant="danger"
              onPress={() => void remove(removing)}
              style={styles.flex}
            />
          </View>
        </View>
      ) : (
        <AppButton
          label={recording ? `${text.stop} (${clock(live.durationMillis / 1000)})` : text.record}
          icon={recording ? 'stop' : 'mic'}
          pending={busy}
          onPress={() => void (recording ? stop() : start())}
        />
      )}
      {error ? (
        <AppText variant="bodySmall" color={colors.dangerInk} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  confirm: { gap: spacing.sm },
});
