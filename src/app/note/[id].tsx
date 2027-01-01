import { randomUUID } from 'expo-crypto';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { printToFileAsync } from 'expo-print';
import { usePreventRemove, useLocalSearchParams, useRouter } from 'expo-router';
import { shareAsync } from 'expo-sharing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, KeyboardAvoidingView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { BottomSheet, ConfirmDialog, useToast } from '@/components/overlays';
import {
  AppButton,
  AppText,
  EmptyState,
  ErrorState,
  FilterChip,
  IconButton,
  SegmentedControl,
  Skeleton,
  SkeletonBlock,
  TextField,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { editorCall, editorPage, type EditorMessage } from '@/features/notes/editorPage';
import { NoteAiSheet, type AiSource } from '@/features/notes/NoteAiSheet';
import { noteCss, pdfPage, textToHtml } from '@/features/notes/noteFormat';
import { deleteNote, folderNames, getNote, listNotes, PAPERS, saveNote, type Note } from '@/features/notes/noteStore';
import { RecordingsSheet } from '@/features/notes/RecordingsSheet';
import { copy } from '@/lib/copy';
import { spacing, textStyles, useTheme } from '@/theme';

const text = copy.notes;
const PAPER_OPTIONS = PAPERS.map((value) => ({ value, label: text.papers[value] }));
// If the page does not answer, leave with what was last saved.
const ANSWER_MS = 1500;

type Sheet = 'options' | 'recordings' | 'delete' | null;

// SCR-21. Loads the note, then hands over to the editor.
export default function NoteScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const uid = user?.uid;
  const [state, setState] = useState<'loading' | 'missing' | 'error' | { note: Note; html: string }>('loading');
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    getNote(uid, id).then(
      (found) => {
        if (active) setState(found ?? 'missing');
      },
      () => {
        if (active) setState('error');
      },
    );
    return () => {
      active = false;
    };
  }, [uid, id, run]);

  if (uid && typeof state === 'object') return <NoteEditor uid={uid} start={state.note} startHtml={state.html} />;
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
      <IconButton icon="chevron-back" label={copy.action.back} onPress={() => router.back()} />
      <View style={styles.loading}>
        {state === 'missing' ? (
          <EmptyState pose="sniff" title={text.missingTitle} body={text.missingBody} />
        ) : state === 'error' ? (
          <ErrorState
            title={text.errorTitle}
            body={text.errorBody}
            onRetry={() => {
              setState('loading');
              setRun(run + 1);
            }}
          />
        ) : (
          <Skeleton label={text.loadingOne}>
            <SkeletonBlock height={40} />
            <SkeletonBlock height={240} />
          </Skeleton>
        )}
      </View>
    </SafeAreaView>
  );
}

function NoteEditor({ uid, start, startHtml }: { uid: string; start: Note; startHtml: string }) {
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const web = useRef<WebView<object>>(null);
  const [note, setNote] = useState(start);
  // What the next save writes. Kept in a ref so a save never uses an older render's text.
  const latest = useRef({ note: start, html: startHtml });
  const [page] = useState(() => editorPage(startHtml, start.paper, colors, randomUUID()));
  const [status, setStatus] = useState<'saved' | 'dirty' | 'failed'>('saved');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [source, setSource] = useState<AiSource | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState(start.folder);
  const [exporting, setExporting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [blocked, setBlocked] = useState<(() => void) | null>(null);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const edits = useRef(0);
  const flushed = useRef<(() => void) | null>(null);
  const backTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const call = useCallback((...args: Parameters<typeof editorCall>) => {
    web.current?.injectJavaScript(editorCall(...args));
  }, []);

  // One save at a time, always the newest text. Resolves to false when the phone could not store it.
  const save = useCallback((): Promise<boolean> => {
    const edit = edits.current;
    queue.current = queue.current.then(async () => {
      try {
        latest.current.note = { ...latest.current.note, updatedAt: new Date().toISOString() };
        await saveNote(uid, latest.current.note, latest.current.html);
        if (edits.current === edit) setStatus('saved');
        return true;
      } catch {
        setStatus('failed');
        return false;
      }
    });
    return queue.current;
  }, [uid]);

  const change = useCallback(
    (patch: Partial<Note>): Promise<boolean> => {
      latest.current.note = { ...latest.current.note, ...patch };
      setNote(latest.current.note);
      edits.current += 1;
      setStatus('dirty');
      return save();
    },
    [save],
  );

  // Asks the page for text typed in the last moment, then waits for it to be stored.
  const flush = useCallback(async (): Promise<boolean> => {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ANSWER_MS);
      flushed.current = () => {
        clearTimeout(timer);
        resolve();
      };
      call('flush');
    });
    flushed.current = null;
    return save();
  }, [call, save]);

  const disablePrevention = usePreventRemove(status !== 'saved' && !leaving, ({ repeat }) => {
    void flush().then((ok) => (ok ? setLeaving(() => repeat) : setBlocked(() => repeat)));
  });
  // Navigation runs after the render that turned prevention off.
  useEffect(() => {
    leaving?.();
  }, [leaving]);
  const leave = (go: () => void) => {
    disablePrevention();
    setLeaving(() => go);
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') call('flush');
    });
    return () => subscription.remove();
  }, [call]);

  useEffect(() => {
    call('style', noteCss(note.paper, colors));
  }, [call, note.paper, colors]);

  // The page closes an open drawing first. Without an answer the note closes anyway.
  const goBack = useCallback(() => {
    if (backTimer.current) return;
    backTimer.current = setTimeout(() => {
      backTimer.current = null;
      router.back();
    }, ANSWER_MS);
    call('back');
  }, [call, router]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => {
      subscription.remove();
      if (backTimer.current) clearTimeout(backTimer.current);
      backTimer.current = null;
    };
  }, [goBack]);

  const addPicture = async () => {
    try {
      const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.6 });
      const asset = picked.assets?.[0];
      if (!asset) return;
      if (!asset.base64) throw new Error('no data');
      call('image', `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`);
    } catch {
      toast.show(text.imageFailed);
    }
  };

  const onMessage = (event: WebViewMessageEvent) => {
    const message = JSON.parse(event.nativeEvent.data) as EditorMessage;
    switch (message.type) {
      case 'ready':
        // The theme or paper may have changed while the page was loading.
        call('style', noteCss(latest.current.note.paper, colors));
        return;
      case 'dirty':
        edits.current += 1;
        setStatus('dirty');
        return;
      case 'change':
        latest.current.html = message.html;
        latest.current.note = { ...latest.current.note, text: message.text };
        if (flushed.current) flushed.current();
        else void save();
        return;
      case 'image':
        void addPicture();
        return;
      case 'imageFailed':
        toast.show(text.imageFailed);
        return;
      case 'ask':
        setSource({ selection: message.selection, text: message.text, media: message.media });
        return;
      case 'back':
        if (backTimer.current) clearTimeout(backTimer.current);
        backTimer.current = null;
        if (!message.handled) router.back();
    }
  };

  const exportPdf = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await flush();
      const { note: current, html } = latest.current;
      const { uri } = await printToFileAsync({ html: pdfPage(current.title, current.paper, html) });
      setSheet(null);
      await shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    } catch {
      toast.show(text.exportFailed);
    } finally {
      setExporting(false);
    }
  };

  const remove = async () => {
    // A save still running would bring the note back.
    await queue.current;
    try {
      deleteNote(uid, latest.current.note);
      setSheet(null);
      leave(() => router.back());
    } catch {
      setDeleteError(text.deleteFailed);
    }
  };

  const openOptions = () => {
    setFolder(note.folder);
    setSheet('options');
    listNotes(uid).then(
      (notes) => setFolders(folderNames(notes)),
      () => setFolders([]),
    );
  };
  const closeOptions = () => {
    setSheet(null);
    if (folder.trim() !== note.folder) void change({ folder: folder.trim() });
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={styles.header}>
          <IconButton icon="chevron-back" label={copy.action.back} onPress={goBack} />
          <AppText
            variant="caption"
            color={status === 'failed' ? colors.dangerInk : colors.textMuted}
            accessibilityLiveRegion={status === 'failed' ? 'assertive' : 'none'}
            style={styles.flex}
          >
            {status === 'saved' ? text.saved : status === 'dirty' ? text.saving : text.saveFailed}
          </AppText>
          <IconButton icon="sparkles-outline" label={text.ai.open} onPress={() => call('ask')} />
          <IconButton icon="mic-outline" label={text.audio.open} onPress={() => setSheet('recordings')} />
          <IconButton icon="ellipsis-vertical" label={text.options} onPress={openOptions} />
        </View>
        <TextInput
          accessibilityLabel={text.titleField}
          placeholder={text.untitled}
          placeholderTextColor={colors.textMuted}
          value={note.title}
          maxLength={120}
          onChangeText={(title) => void change({ title })}
          style={[styles.title, textStyles.h2, { color: colors.text }]}
        />
        <WebView<object>
          ref={web}
          testID="note-editor"
          source={{ html: page }}
          originWhitelist={['about:*']}
          onShouldStartLoadWithRequest={(request) => request.url.startsWith('about:')}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          domStorageEnabled={false}
          keyboardDisplayRequiresUserAction={false}
          hideKeyboardAccessoryView
          overScrollMode="never"
          onMessage={onMessage}
          style={{ backgroundColor: colors.surface }}
        />
      </KeyboardAvoidingView>

      {source ? (
        <NoteAiSheet
          source={source}
          onClose={() => setSource(null)}
          onApply={(result, where) => {
            call('insert', textToHtml(result), where);
            setSource(null);
          }}
        />
      ) : null}
      {sheet === 'recordings' ? (
        <RecordingsSheet
          uid={uid}
          noteId={note.id}
          recordings={note.recordings}
          onChange={async (recordings) => {
            if (!(await change({ recordings }))) throw new Error('not saved');
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      <BottomSheet visible={sheet === 'options'} onDismiss={closeOptions} title={text.options}>
        <SegmentedControl
          label={text.paper}
          options={PAPER_OPTIONS}
          value={note.paper}
          onChange={(paper) => void change({ paper })}
        />
        <TextField
          label={text.folder}
          value={folder}
          maxLength={40}
          helper={text.folderHelper}
          onChangeText={setFolder}
          inputProps={{ returnKeyType: 'done', onSubmitEditing: closeOptions }}
        />
        {folders.length > 0 ? (
          <View style={styles.chips}>
            {folders.map((name) => (
              <FilterChip key={name} label={name} selected={folder === name} onPress={() => setFolder(name)} />
            ))}
          </View>
        ) : null}
        <AppButton
          label={text.exportPdf}
          variant="secondary"
          icon="document-outline"
          pending={exporting}
          onPress={() => void exportPdf()}
        />
        <AppButton
          label={text.delete}
          variant="ghost"
          icon="trash-outline"
          onPress={() => {
            setDeleteError(null);
            setSheet('delete');
          }}
        />
      </BottomSheet>
      <ConfirmDialog
        visible={sheet === 'delete'}
        title={text.deleteTitle}
        body={text.deleteBody}
        confirmLabel={copy.action.delete}
        destructive
        error={deleteError}
        onConfirm={() => void remove()}
        onCancel={() => setSheet(null)}
      />
      <ConfirmDialog
        visible={blocked !== null}
        title={text.leaveTitle}
        body={text.leaveBody}
        confirmLabel={text.leave}
        cancelLabel={text.stay}
        destructive
        onConfirm={() => {
          if (blocked) leave(blocked);
          setBlocked(null);
        }}
        onCancel={() => setBlocked(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { padding: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm },
  title: { minHeight: 48, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
