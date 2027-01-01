import type { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';

import type { LucaHandle } from '@/components';
import { copy, fmt } from '@/lib/copy';

import { LucaBanner } from './LucaBanner';
import { useOnboarding } from './OnboardingProvider';

const ICONS: (keyof typeof Ionicons.glyphMap)[] = ['home', 'calendar', 'folder-open', 'checkmark'];
const LAST = copy.tour.tips.length - 1;

// Four tips after onboarding. `ticked` turns true once a task is finished while the tour is open.
export function TodayTour({ ticked }: { ticked: boolean }) {
  const { markTourSeen, closeTour } = useOnboarding();
  const [tip, setTip] = useState(0);
  const luca = useRef<LucaHandle>(null);
  const over = ticked || tip === LAST;

  useEffect(() => {
    if (ticked) luca.current?.ears();
    else luca.current?.nod(tip % 2 === 0 ? -6 : 6);
    luca.current?.wag(ticked ? 12 : 3);
  }, [tip, ticked]);

  useEffect(() => {
    if (over) markTourSeen();
  }, [over, markTourSeen]);

  return (
    <LucaBanner
      ref={luca}
      pose={ticked ? 'bow' : 'sit'}
      icon={ticked ? undefined : ICONS[tip]}
      caption={ticked ? undefined : fmt(copy.tour.progress, { n: tip + 1 })}
      message={ticked ? copy.tour.ticked : copy.tour.tips[tip]}
      actionLabel={over ? undefined : copy.tour.next}
      onAction={() => setTip((current) => Math.min(LAST, current + 1))}
      closeLabel={copy.tour.close}
      onClose={closeTour}
    />
  );
}
