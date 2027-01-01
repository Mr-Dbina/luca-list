import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';

import { THEME_STORAGE_KEY } from '@/theme/ThemeProvider';
import { darkColors, lightColors } from '@/theme/tokens';

import { TasksWidget } from './TasksWidget';
import { readWidgetTasks } from './widgetData';

// Must match the widget name in app.config.ts.
const WIDGET_NAME = 'Tasks';

async function renderTasks(info: WidgetInfo) {
  const [tasks, theme] = await Promise.all([readWidgetTasks(), AsyncStorage.getItem(THEME_STORAGE_KEY)]);
  const light = <TasksWidget tasks={tasks} info={info} colors={lightColors} />;
  const dark = <TasksWidget tasks={tasks} info={info} colors={darkColors} />;
  if (theme === 'light') return light;
  if (theme === 'dark') return dark;
  // Android switches between the two with the phone.
  return { light, dark };
}

// Android calls this when a widget is added, resized, or due for its regular update, even with the app closed.
export async function widgetTaskHandler({ widgetAction, widgetInfo, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction !== 'WIDGET_DELETED') renderWidget(await renderTasks(widgetInfo));
}

export async function redrawWidget(): Promise<void> {
  await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: renderTasks });
}
