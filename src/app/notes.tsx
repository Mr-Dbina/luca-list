import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomSheet, useToast } from '@/components/overlays';
import {
  AppButton,
  AppText,
  Card,
  EmptyState,
  ErrorState,
  FilterChip,
  ScreenHeader,
  Skeleton,
  SkeletonBlock,
  TextField,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { TEMPLATES, templatePaper, textToHtml, type Template } from '@/features/notes/noteFormat';
import { createNote, findNotes, folderNames, listNotes, type Note } from '@/features/notes/noteStore';
import { useFocusLoad } from '@/features/tasks/hooks';
import { copy } from '@/lib/copy';
import { formatDueDate, toLocalDateString } from '@/lib/dates';
import { spacing, useTheme } from '@/theme';

const text = copy.notes;

function NoteRow({ note, onPress }: { note: Note; onPress: () => void }) {
  const title = note.title.trim() || text.untitled;
  const date = formatDueDate(toLocalDateString(new Date(note.updatedAt)));
  const detail = note.folder ? `${date} · ${note.folder}` : date;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress}>
      <Card style={styles.row}>
        <AppText variant="h3" numberOfLines={1}>
          {title}
        </AppText>
        {note.text ? (
          <AppText variant="bodySmall" muted numberOfLines={2}>
            {note.text}
          </AppText>
        ) : null}
        <AppText variant="caption" muted>
          {detail}
        </AppText>
      </Card>
    </Pressable>
  );
}

// SCR-20
export default function NotesScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const loaded = useFocusLoad((uid) => listNotes(uid), []);
  const [search, setSearch] = useState('');
  const [picked, setFolder] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [creating, setCreating] = useState(false);

  const notes = loaded.data ?? [];
  const folders = folderNames(notes);
  // The folder disappears with its last note.
  const folder = picked !== null && folders.includes(picked) ? picked : null;
  const shown = findNotes(notes, search, folder);

  const open = (id: string) => router.push({ pathname: '/note/[id]', params: { id } } as unknown as Href);

  const create = async (template: Template) => {
    if (!user || creating) return;
    setCreating(true);
    try {
      const start = text.template[template];
      const id = await createNote(
        user.uid,
        { title: start.title, folder: folder ?? '', paper: templatePaper[template], text: start.text },
        start.text ? textToHtml(start.text) : '',
      );
      setChoosing(false);
      open(id);
    } catch {
      toast.show(text.createFailed);
    } finally {
      setCreating(false);
    }
  };

  let empty;
  if (loaded.status === 'loading') {
    empty = (
      <Skeleton label={text.loading}>
        <SkeletonBlock height={96} />
        <SkeletonBlock height={96} />
      </Skeleton>
    );
  } else if (loaded.status === 'error') {
    empty = <ErrorState title={text.errorTitle} body={text.errorBody} onRetry={() => void loaded.retry()} />;
  } else if (notes.length === 0) {
    empty = (
      <EmptyState
        pose="pencil"
        title={text.empty.title}
        body={text.empty.body}
        actionLabel={text.add}
        onAction={() => setChoosing(true)}
      />
    );
  } else {
    empty = <EmptyState pose="sniff" title={text.noMatch.title} body={text.noMatch.body} />;
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={styles.top}>
        <ScreenHeader title={text.title} onBack={() => router.back()} />
        {notes.length > 0 ? (
          <TextField
            label={text.search}
            value={search}
            onChangeText={setSearch}
            maxLength={80}
            counterFrom={81}
            inputProps={{ returnKeyType: 'search', autoCorrect: false }}
          />
        ) : null}
        {folders.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityLabel={text.folderGroup}
            contentContainerStyle={styles.folders}
          >
            <FilterChip label={text.allFolders} selected={folder === null} onPress={() => setFolder(null)} />
            {folders.map((name) => (
              <FilterChip key={name} label={name} selected={folder === name} onPress={() => setFolder(name)} />
            ))}
          </ScrollView>
        ) : null}
      </View>
      <FlatList
        data={loaded.status === 'ready' ? shown : []}
        keyExtractor={(note) => note.id}
        renderItem={({ item }) => <NoteRow note={item} onPress={() => open(item.id)} />}
        ListEmptyComponent={empty}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
      />
      {loaded.status === 'ready' ? (
        <View style={styles.footer}>
          <AppText variant="caption" muted style={styles.center}>
            {text.onPhone}
          </AppText>
          {notes.length > 0 ? <AppButton label={text.add} icon="add" onPress={() => setChoosing(true)} /> : null}
        </View>
      ) : null}
      <BottomSheet visible={choosing} onDismiss={() => setChoosing(false)} title={text.template.title}>
        {TEMPLATES.map((template) => (
          <AppButton
            key={template}
            label={text.template[template].name}
            variant={template === 'blank' ? 'primary' : 'secondary'}
            disabled={creating}
            onPress={() => void create(template)}
          />
        ))}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  top: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  folders: { gap: spacing.sm, paddingVertical: spacing.xs },
  list: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  row: { gap: spacing.xs },
  footer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm },
  center: { textAlign: 'center' },
});
