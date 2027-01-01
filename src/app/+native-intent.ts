import { holdWidgetLink } from '@/features/widget/widgetLink';

// The OAuth callback page opens bare syncore:// only to bring the app forward. Routing it to "/" would leave the
// screen that is still polling for the sign-in, so a running app stays on its current screen.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (initial && holdWidgetLink(path)) return '/';
  return !initial && /^syncore:\/\/\/?$/.test(path) ? null : path;
}
