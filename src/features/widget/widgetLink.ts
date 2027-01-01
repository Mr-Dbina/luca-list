import type { Href } from 'expo-router';

const WIDGET_LINK = /^syncore:\/\/(new-task|task\/[^/?#]+)$/;

let pending: Href | null = null;

// Holds a widget link that started the app. Opening it directly would leave no screen behind it.
export function holdWidgetLink(path: string): boolean {
  const match = WIDGET_LINK.exec(path);
  if (match) pending = `/${match[1]}` as Href;
  return match !== null;
}

export function takeWidgetLink(): Href | null {
  const link = pending;
  pending = null;
  return link;
}
