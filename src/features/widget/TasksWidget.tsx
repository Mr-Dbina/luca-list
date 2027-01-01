import { FlexWidget, ImageWidget, TextWidget, type ColorProp, type WidgetInfo } from 'react-native-android-widget';

import { priorityBar } from '@/features/tasks/taskRules';
import { copy, fmt } from '@/lib/copy';
import { formatDueDate, formatDueTime, todayLocalDate } from '@/lib/dates';
import { radius, type ThemeColors } from '@/theme/tokens';

import { layoutWidget, splitWidgetTasks, WIDGET, type WidgetRow, type WidgetTask } from './widgetData';

// Android draws this tree as a picture. Only widget components work here: no hooks, no React Native views.

const text = copy.widget;

const link = (path: string) => ({ clickAction: 'OPEN_URI', clickActionData: { uri: `syncore://${path}` } });

function dueLabel(row: WidgetRow, today: string): string {
  if (row.overdue) return copy.tasks.overdueMarker;
  const time = row.dueTime ? formatDueTime(row.dueTime) : null;
  if (!row.dueDate) return copy.tasks.group.noDate;
  if (row.dueDate === today) return time ?? copy.calendar.anytime;
  return time ? `${formatDueDate(row.dueDate)}, ${time}` : formatDueDate(row.dueDate);
}

interface Props {
  // Null when nobody is signed in.
  tasks: WidgetTask[] | null;
  info: Pick<WidgetInfo, 'width' | 'height' | 'screenInfo'>;
  colors: ThemeColors;
  today?: string;
}

export function TasksWidget({ tasks, info, colors, today = todayLocalDate() }: Props) {
  // The library types colors as `#...`; every color used here is one.
  const c = (name: keyof ThemeColors) => colors[name] as ColorProp;
  const size = { width: info.width, height: info.height, fontScale: info.screenInfo.fontScale };
  const layout = layoutWidget(tasks ?? [], today, size);
  const { compact, wide, rowHeight } = layout;
  const root = {
    width: 'match_parent',
    height: 'match_parent',
    backgroundColor: c('bg'),
    borderColor: c('border'),
    borderWidth: 1,
    borderRadius: radius.xl,
  } as const;

  if (layout.today.length + layout.next.length === 0) {
    const message = tasks ? text.empty : text.signedOut;
    const dog = Math.min(72, size.height - 2 * WIDGET.padding - 48 * size.fontScale);
    return (
      <FlexWidget
        clickAction="OPEN_APP"
        accessibilityLabel={message}
        style={{ ...root, padding: WIDGET.padding, alignItems: 'center', justifyContent: 'center', flexGap: 8 }}
      >
        {dog >= 32 ? (
          <ImageWidget image={require('../../../assets/dog-mark.png')} imageWidth={dog} imageHeight={dog} />
        ) : null}
        <TextWidget
          text={message}
          maxLines={2}
          truncate="END"
          style={{ fontSize: 14, color: c('textMuted'), textAlign: 'center' }}
        />
      </FlexWidget>
    );
  }

  const row = (item: WidgetRow) => {
    const due = dueLabel(item, today);
    const later = item.dueDate === null || item.dueDate > today;
    return (
      <FlexWidget
        key={item.id}
        {...link(`task/${encodeURIComponent(item.id)}`)}
        accessibilityLabel={`${item.title}, ${due}`}
        style={{
          width: 'match_parent',
          height: rowHeight,
          flexDirection: 'row',
          alignItems: 'center',
          flexGap: 8,
          ...(compact
            ? {}
            : {
                backgroundColor: c('surface'),
                borderColor: c('border'),
                borderWidth: 1,
                borderRadius: radius.md,
                paddingHorizontal: 8,
              }),
        }}
      >
        <FlexWidget
          style={{
            width: 4,
            height: 16,
            borderRadius: 2,
            backgroundColor: priorityBar(item, colors) as ColorProp,
          }}
        />
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget
            text={item.title}
            maxLines={1}
            truncate="END"
            style={{
              fontSize: 14,
              fontWeight: '500',
              // Without the due text on the right, color is what tells these apart.
              color: c(!wide && item.overdue ? 'dangerInk' : compact && later ? 'textMuted' : 'text'),
            }}
          />
        </FlexWidget>
        {wide ? (
          <TextWidget
            text={due}
            maxLines={1}
            style={{ fontSize: 12, color: c(item.overdue ? 'dangerInk' : 'textMuted') }}
          />
        ) : null}
      </FlexWidget>
    );
  };

  if (compact) {
    return (
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          ...root,
          paddingHorizontal: WIDGET.padding,
          justifyContent: 'center',
          flexGap: WIDGET.gap,
        }}
      >
        {[...layout.today, ...layout.next].map(row)}
      </FlexWidget>
    );
  }

  const count = splitWidgetTasks(tasks ?? [], today).today.length;
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ ...root, padding: WIDGET.padding }}>
      <FlexWidget
        style={{
          width: 'match_parent',
          height: WIDGET.header,
          marginBottom: WIDGET.headerGap,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexGap: 8 }}>
          <TextWidget
            text={count > 0 ? text.today : text.next}
            maxLines={1}
            truncate="END"
            style={{ fontSize: 18, fontWeight: '700', color: c('text') }}
          />
          {count > 0 ? (
            <TextWidget
              text={String(count)}
              accessibilityLabel={fmt(text.count, { count })}
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: c('accent'),
                backgroundColor: c('accentSoft'),
                borderRadius: 10,
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            />
          ) : null}
        </FlexWidget>
        <FlexWidget
          {...link('new-task')}
          accessibilityLabel={copy.tab.addLabel}
          style={{
            width: WIDGET.header,
            height: WIDGET.header,
            borderRadius: WIDGET.header / 2,
            backgroundColor: c('accent'),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <TextWidget text="+" allowFontScaling={false} style={{ fontSize: 22, color: c('onAccent') }} />
        </FlexWidget>
      </FlexWidget>
      <FlexWidget style={{ width: 'match_parent', flexGap: WIDGET.gap }}>
        {layout.today.map(row)}
        {layout.today.length > 0 && layout.next.length > 0 ? (
          <FlexWidget style={{ height: layout.labelHeight, justifyContent: 'center' }}>
            <TextWidget text={text.next} style={{ fontSize: 12, fontWeight: '700', color: c('textMuted') }} />
          </FlexWidget>
        ) : null}
        {layout.next.map(row)}
      </FlexWidget>
    </FlexWidget>
  );
}
