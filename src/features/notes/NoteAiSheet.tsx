import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Luca } from '@/components';
import { BottomSheet } from '@/components/overlays';
import { AppButton, AppText, Card, FilterChip, TextField } from '@/components/ui';
import { copy } from '@/lib/copy';
import { toAppError } from '@/lib/errors';
import { spacing, useTheme } from '@/theme';

import { askNoteAi, NOTE_ACTIONS, NOTE_AI_MAX, type NoteAction } from './noteAi';

const text = copy.notes.ai;

export interface AiSource {
  selection: string;
  text: string;
  // Pictures would be lost if the whole note were replaced.
  media: boolean;
}

// CMP-31
export function NoteAiSheet({
  source,
  onApply,
  onClose,
}: {
  source: AiSource;
  onApply: (result: string, where: 'selection' | 'all' | 'end') => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const input = source.selection || source.text;
  const [action, setAction] = useState<NoteAction>(input ? 'summarize' : 'generate');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const run = async () => {
    if (busy) return;
    const body = (action === 'generate' ? prompt : input).trim();
    if (!body) {
      setError(action === 'generate' ? text.promptRequired : text.emptyNote);
      return;
    }
    if (body.length > NOTE_AI_MAX) {
      setError(text.tooLong);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const answer = await askNoteAi(action, body, { signal: controller.signal });
      if (!controller.signal.aborted) setResult(answer);
    } catch (caught) {
      if (!controller.signal.aborted) setError(toAppError(caught).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  let body;
  if (busy) {
    body = (
      <View style={styles.busy} accessible accessibilityLiveRegion="polite" accessibilityLabel={text.working}>
        <Luca pose="tilt" size={140} />
        <AppText variant="body" muted>
          {text.working}
        </AppText>
      </View>
    );
  } else if (result !== null) {
    body = (
      <>
        <AppText variant="label" muted accessibilityRole="header">
          {text.result}
        </AppText>
        <Card>
          <AppText variant="body" selectable>
            {result}
          </AppText>
        </Card>
        {source.selection ? (
          <AppButton label={text.replaceSelection} onPress={() => onApply(result, 'selection')} />
        ) : source.text && !source.media ? (
          <AppButton label={text.replaceNote} variant="secondary" onPress={() => onApply(result, 'all')} />
        ) : null}
        <AppButton
          label={text.add}
          variant={source.selection ? 'secondary' : 'primary'}
          onPress={() => onApply(result, 'end')}
        />
        <AppButton label={text.discard} variant="ghost" onPress={() => setResult(null)} />
      </>
    );
  } else {
    body = (
      <>
        <View style={styles.chips}>
          {NOTE_ACTIONS.map((value) => (
            <FilterChip
              key={value}
              label={text.action[value]}
              selected={action === value}
              onPress={() => {
                setAction(value);
                setError(null);
              }}
            />
          ))}
        </View>
        {action === 'generate' ? (
          <TextField
            label={text.prompt}
            value={prompt}
            onChangeText={(next) => {
              setPrompt(next);
              setError(null);
            }}
            maxLength={500}
            multiline
            inputProps={{ placeholder: text.promptPlaceholder }}
          />
        ) : (
          <AppText variant="body">{source.selection ? text.onSelection : text.onNote}</AppText>
        )}
        {error ? (
          <AppText variant="bodySmall" color={colors.dangerInk} accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}
        <AppButton label={text.action[action]} icon="sparkles" onPress={() => void run()} />
        <AppText variant="caption" muted>
          {text.notice}
        </AppText>
      </>
    );
  }

  return (
    <BottomSheet visible onDismiss={onClose} title={text.title}>
      {body}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  busy: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
});
