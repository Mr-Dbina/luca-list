import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { AuthStatus } from '@/features/auth/AuthProvider';
import { listHome } from '@/features/tasks/taskService';
import { todayLocalDate } from '@/lib/dates';
import { onTasksSaved } from '@/lib/offlineStore';
import { useTheme } from '@/theme';

import { clearWidgetTasks, saveWidgetTasks } from './widgetData';
import { takeWidgetLink } from './widgetLink';
import { redrawWidget } from './widgetTask';

const ignore = () => {
  // The widget keeps its last picture. The next change or regular update draws it again.
};

// Keeps the home-screen widget in step with the signed-in account and the app's theme.
export function useTaskWidget(status: AuthStatus, uid: string | undefined, canOpen: boolean) {
  const router = useRouter();
  // "/" only redirects. A screen opened before it has done so would be replaced.
  const started = usePathname() !== '/';
  const { preference } = useTheme();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (status === 'signedOut') void clearWidgetTasks().then(redrawWidget).catch(ignore);
    if (status !== 'signedIn' || !uid) return;
    let active = true;
    const refresh = async () => {
      const today = todayLocalDate();
      const { open } = await listHome(uid, today, today);
      if (!active) return;
      await saveWidgetTasks(open);
      await redrawWidget();
    };
    const start = () => void refresh().catch(ignore);
    start();
    const stop = onTasksSaved(start);
    return () => {
      active = false;
      stop();
    };
  }, [status, uid, preference]);

  // A tap that started the app opens its screen on top of Home, so closing that screen has somewhere to go.
  useEffect(() => {
    if (status !== 'signedOut' && !(canOpen && started)) return;
    const link = takeWidgetLink();
    if (link && canOpen) router.push(link);
  }, [status, canOpen, started, router]);
}
